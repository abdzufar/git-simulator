import { describe, expect, it } from "vitest";
import {
  checkoutBranch,
  checkoutCommit,
  commitChanges,
  createBranch,
  deleteBranch,
  findLca,
  getHeadCommitId,
  getReachableCommitIds,
  mergeBranch,
  previewOperation,
  rebaseOnto,
  validateBranchName,
} from "../engine";
import { getPresetById } from "../presets";

describe("git DAG engine", () => {
  it("computes LCA accurately and distinguishes fast-forward vs 3-way merge", () => {
    const ffPreset = getPresetById("fast-forward-ready").initialState;
    expect(findLca(ffPreset, "c2", "c4")).toBe("c2");

    // Fast-forward slides main to c4 with zero new commits
    const ffResult = mergeBranch(ffPreset, "feature", "ff");
    expect(ffResult.ok).toBe(true);
    if (!ffResult.ok) return;
    expect(ffResult.state.branches.main.targetCommitId).toBe("c4");
    expect(ffResult.state.commitOrder).toEqual(ffPreset.commitOrder);
    expect(ffResult.transition.kind).toBe("merge-ff");
    expect(ffResult.transition.cliCommand).toBe("git merge feature");

    // --no-ff creates a 2-parent merge commit even when fast-forward is possible
    const noFfResult = mergeBranch(ffPreset, "feature", "3way");
    expect(noFfResult.ok).toBe(true);
    if (!noFfResult.ok) return;
    expect(noFfResult.transition.cliCommand).toBe("git merge --no-ff feature");
    const mergeCommitId = noFfResult.state.branches.main.targetCommitId;
    const mergeCommit = noFfResult.state.commits[mergeCommitId];
    expect(mergeCommit.isMergeCommit).toBe(true);
    expect(mergeCommit.parentIds).toEqual(["c2", "c4"]);
  });

  it("blocks fast-forward on diverged branches and executes 3-way merge cleanly", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    expect(findLca(diverged, "c4", "c2")).toBe("c1");

    const blockedFf = mergeBranch(diverged, "main", "ff");
    expect(blockedFf.ok).toBe(false);
    if (!blockedFf.ok) {
      expect(blockedFf.error).toContain("diverged");
    }

    const mergeResult = mergeBranch(diverged, "main", "3way");
    expect(mergeResult.ok).toBe(true);
    if (!mergeResult.ok) return;
    expect(mergeResult.transition.cliCommand).toBe("git merge main");
    const newId = mergeResult.state.branches.feature.targetCommitId;
    expect(mergeResult.state.commits[newId].parentIds).toEqual(["c4", "c2"]);
    expect(mergeResult.state.commits[newId].isMergeCommit).toBe(true);
  });

  it("rebases diverged commits with new SHAs, rebasedFromId links, and linear history", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    const rebaseResult = rebaseOnto(diverged, "main");
    expect(rebaseResult.ok).toBe(true);
    if (!rebaseResult.ok) return;

    const { state, transition } = rebaseResult;
    expect(transition.cliCommand).toBe("git rebase main");
    expect(transition.highlights.createdCommitIds).toHaveLength(2);
    expect(transition.highlights.replayedPairs).toHaveLength(2);

    const [replayed1Id, replayed2Id] = transition.highlights.createdCommitIds;
    const replayed1 = state.commits[replayed1Id];
    const replayed2 = state.commits[replayed2Id];

    expect(replayed1.parentIds).toEqual(["c2"]);
    expect(replayed1.rebasedFromId).toBe("c3");
    expect(replayed1.label).toBe("C3'");
    expect(replayed1.shortSha).not.toBe(diverged.commits.c3.shortSha);

    expect(replayed2.parentIds).toEqual([replayed1Id]);
    expect(replayed2.rebasedFromId).toBe("c4");
    expect(replayed2.label).toBe("C4'");
    expect(replayed2.shortSha).not.toBe(diverged.commits.c4.shortSha);

    expect(state.branches.feature.targetCommitId).toBe(replayed2Id);
    expect(transition.highlights.supersededCommitIds).toEqual(["c3", "c4"]);

    const reachable = getReachableCommitIds(state);
    expect(reachable.has("c3")).toBe(false);
    expect(reachable.has("c4")).toBe(false);
    expect(reachable.has(replayed2Id)).toBe(true);
  });

  it("supports detached HEAD commits, orphaning on checkout, and branch rescue", () => {
    const detached = getPresetById("detached-head").initialState;
    expect(detached.head).toEqual({ type: "detached", commitId: "c4" });

    // Committing while detached moves HEAD forward without moving main
    const commitRes = commitChanges(detached, "Detached experiment");
    expect(commitRes.ok).toBe(true);
    if (!commitRes.ok) return;
    expect(commitRes.state.branches.main.targetCommitId).toBe("c3");
    const newHeadId = getHeadCommitId(commitRes.state);
    expect(commitRes.state.head).toEqual({ type: "detached", commitId: newHeadId });

    // Rescuing detached HEAD with a new branch anchors both c4 and newHeadId
    const rescueRes = createBranch(commitRes.state, "rescue-experiment", true);
    expect(rescueRes.ok).toBe(true);
    if (!rescueRes.ok) return;
    expect(rescueRes.state.head).toEqual({
      type: "branch",
      branchName: "rescue-experiment",
    });
    expect(rescueRes.transition.summary).toContain("anchors");

    // Conversely, switching back to main directly from detached HEAD orphans c4
    const orphanRes = checkoutBranch(detached, "main");
    expect(orphanRes.ok).toBe(true);
    if (!orphanRes.ok) return;
    expect(orphanRes.transition.highlights.supersededCommitIds).toEqual(["c4"]);
    expect(getReachableCommitIds(orphanRes.state).has("c4")).toBe(false);
  });

  it("validates branch names, prevents active branch deletion, and keeps previews pure", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    const beforeSnapshot = JSON.stringify(diverged);

    const preview = previewOperation(diverged, {
      kind: "rebase",
      ontoBranch: "main",
    });
    expect(preview.valid).toBe(true);
    expect(preview.ghostCommits).toHaveLength(2);
    expect(preview.fadedCommitIds).toEqual(["c3", "c4"]);
    expect(JSON.stringify(diverged)).toBe(beforeSnapshot);

    const invalidDelete = deleteBranch(diverged, "feature");
    expect(invalidDelete.ok).toBe(false);

    const validDelete = deleteBranch(diverged, "main");
    expect(validDelete.ok).toBe(true);
    if (validDelete.ok) {
      expect(validDelete.transition.cliCommand).toBe("git branch -D main");
    }

    const detachOnCommit = checkoutCommit(diverged, "c2");
    expect(detachOnCommit.ok).toBe(true);
    if (detachOnCommit.ok) {
      expect(detachOnCommit.state.head).toEqual({
        type: "detached",
        commitId: "c2",
      });
    }

    expect(validateBranchName("feat/new-ui", diverged.branches).ok).toBe(true);
    expect(validateBranchName("bad branch", diverged.branches).ok).toBe(false);
    expect(validateBranchName("HEAD", diverged.branches).ok).toBe(false);
    expect(validateBranchName("main", diverged.branches).ok).toBe(false);
  });
});
