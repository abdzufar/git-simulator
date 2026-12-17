import type {
  Branch,
  BranchColorSlot,
  Commit,
  OperationIntent,
  OperationPreview,
  OperationResult,
  OperationTransition,
  RefMovement,
  RepoState,
} from "./types";

const BRANCH_COLOR_CYCLE: BranchColorSlot[] = [
  "vermilion",
  "teal",
  "plum",
  "amber",
  "cobalt",
];

const DEFAULT_COMMIT_MESSAGES = [
  "Refine module structure",
  "Add edge-case guard",
  "Update UI interaction",
  "Simplify state helper",
  "Fix validation check",
  "Improve layout alignment",
];

export function computeShortSha(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const combined = ((h1 >>> 0).toString(16).padStart(8, "0") +
    (h2 >>> 0).toString(16).padStart(8, "0"));
  return combined.slice(0, 7);
}

export function getHeadCommitId(state: RepoState): string {
  if (state.head.type === "branch") {
    const branch = state.branches[state.head.branchName];
    if (!branch) {
      throw new Error(`HEAD points to missing branch "${state.head.branchName}"`);
    }
    return branch.targetCommitId;
  }
  return state.head.commitId;
}

export function getHeadDisplayLabel(state: RepoState): string {
  return state.head.type === "branch" ? state.head.branchName : "HEAD (detached)";
}

export function getCommitTag(state: RepoState, commitId: string): string {
  const commit = state.commits[commitId];
  return commit ? `${commit.label} (${commit.shortSha})` : commitId;
}

export function getBfsDistances(
  state: RepoState,
  startCommitId: string
): Map<string, number> {
  const distances = new Map<string, number>();
  if (!state.commits[startCommitId]) return distances;

  const queue: Array<{ id: string; dist: number }> = [
    { id: startCommitId, dist: 0 },
  ];
  distances.set(startCommitId, 0);

  let cursor = 0;
  while (cursor < queue.length) {
    const current = queue[cursor++];
    const commit = state.commits[current.id];
    if (!commit) continue;

    for (const parentId of commit.parentIds) {
      if (!state.commits[parentId]) continue;
      if (!distances.has(parentId)) {
        distances.set(parentId, current.dist + 1);
        queue.push({ id: parentId, dist: current.dist + 1 });
      }
    }
  }
  return distances;
}

export function getAncestors(state: RepoState, startCommitId: string): Set<string> {
  return new Set(getBfsDistances(state, startCommitId).keys());
}

export function findLca(
  state: RepoState,
  commitAId: string,
  commitBId: string
): string | null {
  const distA = getBfsDistances(state, commitAId);
  const distB = getBfsDistances(state, commitBId);

  const common: string[] = [];
  for (const id of distA.keys()) {
    if (distB.has(id)) common.push(id);
  }
  if (common.length === 0) return null;

  // Exclude any common ancestor that is a strict ancestor of another common ancestor.
  const strictAncestorsOfCommon = new Set<string>();
  for (const candidate of common) {
    const candidateAnc = getAncestors(state, candidate);
    candidateAnc.delete(candidate);
    for (const anc of candidateAnc) {
      strictAncestorsOfCommon.add(anc);
    }
  }

  const lowest = common.filter((id) => !strictAncestorsOfCommon.has(id));
  const pool = lowest.length > 0 ? lowest : common;

  pool.sort((x, y) => {
    const scoreX = (distA.get(x) ?? 0) + (distB.get(x) ?? 0);
    const scoreY = (distA.get(y) ?? 0) + (distB.get(y) ?? 0);
    if (scoreX !== scoreY) return scoreX - scoreY;
    return (state.commits[y]?.stepCreated ?? 0) - (state.commits[x]?.stepCreated ?? 0);
  });

  return pool[0] ?? null;
}

export function getBranchReachableCommitIds(state: RepoState): Set<string> {
  const reachable = new Set<string>();
  for (const branchName of state.branchOrder) {
    const branch = state.branches[branchName];
    if (!branch) continue;
    for (const id of getAncestors(state, branch.targetCommitId)) {
      reachable.add(id);
    }
  }
  return reachable;
}

export function getReachableCommitIds(state: RepoState): Set<string> {
  const reachable = getBranchReachableCommitIds(state);
  const headId = getHeadCommitId(state);
  for (const id of getAncestors(state, headId)) {
    reachable.add(id);
  }
  return reachable;
}

export function validateBranchName(
  rawName: string,
  branches: Record<string, Branch>
): { ok: true; name: string } | { ok: false; error: string } {
  const name = rawName.trim();
  if (!name) {
    return { ok: false, error: "Enter a branch name." };
  }
  if (name === "HEAD") {
    return { ok: false, error: '"HEAD" is reserved by Git.' };
  }
  if (/\s/.test(name)) {
    return { ok: false, error: "Branch names cannot contain spaces." };
  }
  if (
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.startsWith(".") ||
    name.endsWith(".") ||
    name.endsWith(".lock") ||
    name.includes("..") ||
    name.includes("//") ||
    /[~^:\\?*[\]@{]/.test(name)
  ) {
    return {
      ok: false,
      error: "Use letters, numbers, '-', '_', or '/' (no '..', spaces, or special ref chars).",
    };
  }
  if (branches[name]) {
    return { ok: false, error: `Branch "${name}" already exists.` };
  }
  return { ok: true, name };
}

function findNewlyUnreachableIds(before: RepoState, after: RepoState): string[] {
  const reachableBefore = getReachableCommitIds(before);
  const reachableAfter = getReachableCommitIds(after);
  return before.commitOrder.filter(
    (id) => reachableBefore.has(id) && !reachableAfter.has(id)
  );
}

function pickNextBranchColor(state: RepoState): BranchColorSlot {
  const used = new Set(
    state.branchOrder.map((name) => state.branches[name]?.colorSlot).filter(Boolean)
  );
  for (const slot of BRANCH_COLOR_CYCLE) {
    if (!used.has(slot)) return slot;
  }
  return BRANCH_COLOR_CYCLE[state.branchOrder.length % BRANCH_COLOR_CYCLE.length];
}

function cloneState(state: RepoState): RepoState {
  const commits: Record<string, Commit> = {};
  for (const [id, commit] of Object.entries(state.commits)) {
    commits[id] = { ...commit, parentIds: [...commit.parentIds] };
  }
  const branches: Record<string, Branch> = {};
  for (const [name, branch] of Object.entries(state.branches)) {
    branches[name] = { ...branch };
  }
  return {
    commits,
    commitOrder: [...state.commitOrder],
    branches,
    branchOrder: [...state.branchOrder],
    head:
      state.head.type === "branch"
        ? { type: "branch", branchName: state.head.branchName }
        : { type: "detached", commitId: state.head.commitId },
    stepCounter: state.stepCounter,
    nextCommitNumber: state.nextCommitNumber,
  };
}

function buildCommitNode(
  step: number,
  number: number,
  message: string,
  parentIds: string[],
  createdOnBranch: string,
  options?: { isMergeCommit?: boolean; rebasedFromId?: string; label?: string }
): Commit {
  const id = `c-${step}-${number}`;
  const seed = `${id}:${parentIds.join(",")}:${createdOnBranch}:${message}`;
  return {
    id,
    shortSha: computeShortSha(seed),
    label: options?.label ?? `C${number}`,
    message,
    parentIds,
    createdOnBranch,
    stepCreated: step,
    isMergeCommit: options?.isMergeCommit,
    rebasedFromId: options?.rebasedFromId,
  };
}

export function commitChanges(state: RepoState, rawMessage?: string): OperationResult {
  const headId = getHeadCommitId(state);
  const step = state.stepCounter + 1;
  const num = state.nextCommitNumber;
  const fallbackMessage =
    DEFAULT_COMMIT_MESSAGES[(num - 1) % DEFAULT_COMMIT_MESSAGES.length];
  const message = rawMessage?.trim() ? rawMessage.trim() : fallbackMessage;
  const branchLabel =
    state.head.type === "branch" ? state.head.branchName : "detached";

  const next = cloneState(state);
  const newCommit = buildCommitNode(step, num, message, [headId], branchLabel);

  next.commits[newCommit.id] = newCommit;
  next.commitOrder.push(newCommit.id);
  next.stepCounter = step;
  next.nextCommitNumber = num + 1;

  const movedRefs: RefMovement[] = [];
  if (next.head.type === "branch") {
    const activeBranch = next.branches[next.head.branchName];
    movedRefs.push({
      ref: activeBranch.name,
      fromId: activeBranch.targetCommitId,
      toId: newCommit.id,
    });
    activeBranch.targetCommitId = newCommit.id;
  } else {
    movedRefs.push({
      ref: "HEAD",
      fromId: next.head.commitId,
      toId: newCommit.id,
    });
    next.head = { type: "detached", commitId: newCommit.id };
  }

  const summary =
    state.head.type === "branch"
      ? `Created ${newCommit.label} (${newCommit.shortSha}) on "${state.head.branchName}" with parent ${getCommitTag(state, headId)}, advancing "${state.head.branchName}" to ${newCommit.label}.`
      : `Created detached commit ${newCommit.label} (${newCommit.shortSha}) from ${getCommitTag(state, headId)}. HEAD moved forward directly, but no branch points to ${newCommit.label} yet.`;

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "commit",
    title: `Commit ${newCommit.label} on ${getHeadDisplayLabel(state)}`,
    cliCommand: `git commit -m "${message.replace(/"/g, '\\"')}"`,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs,
      createdCommitIds: [newCommit.id],
      supersededCommitIds: [],
      replayedPairs: [],
      newEdges: [{ fromId: headId, toId: newCommit.id }],
    },
  };

  return { ok: true, state: next, transition };
}

export function createBranch(
  state: RepoState,
  rawName: string,
  checkoutNow = true
): OperationResult {
  const validation = validateBranchName(rawName, state.branches);
  if (!validation.ok) return validation;

  const name = validation.name;
  const headId = getHeadCommitId(state);
  const step = state.stepCounter + 1;
  const next = cloneState(state);

  const wasDetached = state.head.type === "detached";
  const branchReachableBefore = getBranchReachableCommitIds(state);
  const rescuedDetached = wasDetached && !branchReachableBefore.has(headId);

  next.branches[name] = {
    name,
    targetCommitId: headId,
    colorSlot: pickNextBranchColor(state),
  };
  next.branchOrder.push(name);
  next.stepCounter = step;

  const movedRefs: RefMovement[] = [
    { ref: name, fromId: headId, toId: headId },
  ];
  if (checkoutNow) {
    next.head = { type: "branch", branchName: name };
  }

  let summary = checkoutNow
    ? `Created branch "${name}" at ${getCommitTag(state, headId)} and attached HEAD to "${name}".`
    : `Created branch "${name}" pointing at ${getCommitTag(state, headId)} while HEAD remains on ${getHeadDisplayLabel(state)}.`;

  if (rescuedDetached) {
    summary += ` This anchors the previously unbranched detached commit(s) so switching away will no longer orphan them.`;
  }

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "branch-create",
    title: checkoutNow
      ? `Create & switch to ${name}`
      : `Create branch ${name}`,
    cliCommand: checkoutNow ? `git checkout -b ${name}` : `git branch ${name}`,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs,
      createdCommitIds: [],
      supersededCommitIds: [],
      replayedPairs: [],
      newEdges: [],
    },
  };

  return { ok: true, state: next, transition };
}

export function checkoutBranch(
  state: RepoState,
  branchName: string
): OperationResult {
  const branch = state.branches[branchName];
  if (!branch) {
    return { ok: false, error: `Branch "${branchName}" does not exist.` };
  }
  if (state.head.type === "branch" && state.head.branchName === branchName) {
    return { ok: false, error: `HEAD is already on branch "${branchName}".` };
  }

  const fromId = getHeadCommitId(state);
  const step = state.stepCounter + 1;
  const next = cloneState(state);
  next.head = { type: "branch", branchName };
  next.stepCounter = step;

  const orphanedIds = findNewlyUnreachableIds(state, next);

  let summary = `Attached HEAD to branch "${branchName}" at ${getCommitTag(state, branch.targetCommitId)}.`;
  if (orphanedIds.length > 0) {
    const labels = orphanedIds
      .map((id) => state.commits[id]?.label ?? id)
      .join(", ");
    summary += ` Leaving detached HEAD left ${labels} unreachable from any branch.`;
  }

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "checkout-branch",
    title: `Switch HEAD to ${branchName}`,
    cliCommand: `git checkout ${branchName}`,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs: [{ ref: "HEAD", fromId, toId: branch.targetCommitId }],
      createdCommitIds: [],
      supersededCommitIds: orphanedIds,
      replayedPairs: [],
      newEdges: [],
    },
  };

  return { ok: true, state: next, transition };
}

export function checkoutCommit(state: RepoState, commitId: string): OperationResult {
  const target = state.commits[commitId];
  if (!target) {
    return { ok: false, error: `Commit "${commitId}" does not exist.` };
  }
  if (state.head.type === "detached" && state.head.commitId === commitId) {
    return {
      ok: false,
      error: `HEAD is already detached at ${getCommitTag(state, commitId)}.`,
    };
  }

  const fromId = getHeadCommitId(state);
  const step = state.stepCounter + 1;
  const next = cloneState(state);
  next.head = { type: "detached", commitId };
  next.stepCounter = step;

  const orphanedIds = findNewlyUnreachableIds(state, next);

  const pointingBranches = state.branchOrder.filter(
    (name) => state.branches[name]?.targetCommitId === commitId
  );
  let summary = `Detached HEAD directly onto ${getCommitTag(state, commitId)}.`;
  if (pointingBranches.length > 0) {
    summary += ` Even though ${pointingBranches.join(", ")} also point here, HEAD is no longer attached to any branch—new commits will advance HEAD alone.`;
  } else {
    summary += ` Commits created here will not move any branch until you create a new branch.`;
  }
  if (orphanedIds.length > 0) {
    const labels = orphanedIds
      .map((id) => state.commits[id]?.label ?? id)
      .join(", ");
    summary += ` Previously detached commit(s) ${labels} are now unreachable.`;
  }

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "checkout-commit",
    title: `Detach HEAD at ${target.label}`,
    cliCommand: `git checkout ${target.shortSha}`,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs: [{ ref: "HEAD", fromId, toId: commitId }],
      createdCommitIds: [],
      supersededCommitIds: orphanedIds,
      replayedPairs: [],
      newEdges: [],
    },
  };

  return { ok: true, state: next, transition };
}

export function deleteBranch(state: RepoState, branchName: string): OperationResult {
  const target = state.branches[branchName];
  if (!target) {
    return { ok: false, error: `Branch "${branchName}" does not exist.` };
  }
  if (state.head.type === "branch" && state.head.branchName === branchName) {
    return {
      ok: false,
      error: `Cannot delete "${branchName}" while HEAD is checked out on it. Switch branches first.`,
    };
  }

  const step = state.stepCounter + 1;
  const next = cloneState(state);
  delete next.branches[branchName];
  next.branchOrder = next.branchOrder.filter((name) => name !== branchName);
  next.stepCounter = step;

  const orphanedIds = findNewlyUnreachableIds(state, next);
  const forceDelete = orphanedIds.length > 0;

  const summary = forceDelete
    ? `Deleted unmerged branch "${branchName}" (formerly at ${getCommitTag(state, target.targetCommitId)}). ${orphanedIds.length} commit(s) became unreachable from remaining branches.`
    : `Deleted merged branch "${branchName}" (formerly at ${getCommitTag(state, target.targetCommitId)}). Every commit it pointed to remains reachable on other branches.`;

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "branch-delete",
    title: `Delete branch ${branchName}`,
    cliCommand: forceDelete
      ? `git branch -D ${branchName}`
      : `git branch -d ${branchName}`,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs: [],
      createdCommitIds: [],
      supersededCommitIds: orphanedIds,
      replayedPairs: [],
      newEdges: [],
    },
  };

  return { ok: true, state: next, transition };
}

function analyzeMergeInternal(
  state: RepoState,
  sourceBranchName: string,
  mode: "ff" | "3way"
): OperationResult {
  const sourceBranch = state.branches[sourceBranchName];
  if (!sourceBranch) {
    return { ok: false, error: `Source branch "${sourceBranchName}" does not exist.` };
  }
  if (state.head.type === "branch" && state.head.branchName === sourceBranchName) {
    return {
      ok: false,
      error: `Cannot merge "${sourceBranchName}" into itself.`,
    };
  }

  const headId = getHeadCommitId(state);
  const sourceId = sourceBranch.targetCommitId;
  const currentLabel = getHeadDisplayLabel(state);

  if (headId === sourceId) {
    return {
      ok: false,
      error: `${currentLabel} and "${sourceBranchName}" already point to the same commit (${getCommitTag(state, headId)}).`,
    };
  }

  const lcaId = findLca(state, headId, sourceId);
  if (lcaId === sourceId) {
    return {
      ok: false,
      error: `Already up to date: "${sourceBranchName}" (${getCommitTag(state, sourceId)}) is already an ancestor of ${currentLabel}.`,
    };
  }

  const isFastForwardPossible = lcaId === headId;
  const step = state.stepCounter + 1;

  if (mode === "ff") {
    if (!isFastForwardPossible) {
      const lcaText = lcaId ? getCommitTag(state, lcaId) : "their common ancestor";
      return {
        ok: false,
        error: `Fast-forward blocked: ${currentLabel} (${getCommitTag(state, headId)}) and "${sourceBranchName}" (${getCommitTag(state, sourceId)}) diverged after ${lcaText}. Use 3-Way Merge or Rebase.`,
      };
    }

    const next = cloneState(state);
    next.stepCounter = step;
    const movedRefs: RefMovement[] = [];
    if (next.head.type === "branch") {
      next.branches[next.head.branchName].targetCommitId = sourceId;
      movedRefs.push({
        ref: next.head.branchName,
        fromId: headId,
        toId: sourceId,
      });
    } else {
      next.head = { type: "detached", commitId: sourceId };
      movedRefs.push({ ref: "HEAD", fromId: headId, toId: sourceId });
    }

    const transition: OperationTransition = {
      id: `op-${step}`,
      kind: "merge-ff",
      title: `Fast-forward ${currentLabel} to ${sourceBranchName}`,
      cliCommand: `git merge ${sourceBranchName}`,
      before: state,
      after: next,
      summary: `Fast-forwarded ${currentLabel} from ${getCommitTag(state, headId)} to ${getCommitTag(state, sourceId)}. Because ${currentLabel} had no unique commits since ${getCommitTag(state, headId)}, Git simply moved the pointer forward with zero new commits.`,
      highlights: {
        movedRefs,
        createdCommitIds: [],
        supersededCommitIds: [],
        replayedPairs: [],
        newEdges: [],
      },
    };
    return { ok: true, state: next, transition };
  }

  // mode === "3way": creates a two-parent merge commit (diverged default OR explicit --no-ff)
  const next = cloneState(state);
  const num = next.nextCommitNumber;
  const branchTag =
    next.head.type === "branch" ? next.head.branchName : "detached";
  const mergeMessage = `Merge branch '${sourceBranchName}' into ${branchTag}`;
  const mergeCommit = buildCommitNode(
    step,
    num,
    mergeMessage,
    [headId, sourceId],
    branchTag,
    { isMergeCommit: true }
  );

  next.commits[mergeCommit.id] = mergeCommit;
  next.commitOrder.push(mergeCommit.id);
  next.stepCounter = step;
  next.nextCommitNumber = num + 1;

  const movedRefs: RefMovement[] = [];
  if (next.head.type === "branch") {
    next.branches[next.head.branchName].targetCommitId = mergeCommit.id;
    movedRefs.push({
      ref: next.head.branchName,
      fromId: headId,
      toId: mergeCommit.id,
    });
  } else {
    next.head = { type: "detached", commitId: mergeCommit.id };
    movedRefs.push({ ref: "HEAD", fromId: headId, toId: mergeCommit.id });
  }

  const cliCommand = isFastForwardPossible
    ? `git merge --no-ff ${sourceBranchName}`
    : `git merge ${sourceBranchName}`;
  const lcaText = lcaId ? getCommitTag(state, lcaId) : "their shared base";
  const summary = isFastForwardPossible
    ? `Created merge commit ${mergeCommit.label} (${mergeCommit.shortSha}) using --no-ff. Even though fast-forward was possible, Git recorded both parents (${getCommitTag(state, headId)} and ${getCommitTag(state, sourceId)}) to preserve the branch topology.`
    : `Created 3-way merge commit ${mergeCommit.label} (${mergeCommit.shortSha}) uniting ${currentLabel} (${getCommitTag(state, headId)}) and "${sourceBranchName}" (${getCommitTag(state, sourceId)}) from common ancestor ${lcaText}. Neither existing commit changed SHA.`;

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "merge-3way",
    title: isFastForwardPossible
      ? `Merge ${sourceBranchName} (--no-ff)`
      : `3-way merge ${sourceBranchName} into ${currentLabel}`,
    cliCommand,
    before: state,
    after: next,
    summary,
    highlights: {
      movedRefs,
      createdCommitIds: [mergeCommit.id],
      supersededCommitIds: [],
      replayedPairs: [],
      newEdges: [
        { fromId: headId, toId: mergeCommit.id },
        { fromId: sourceId, toId: mergeCommit.id },
      ],
    },
  };

  return { ok: true, state: next, transition };
}

export function mergeBranch(
  state: RepoState,
  sourceBranchName: string,
  mode: "ff" | "3way"
): OperationResult {
  return analyzeMergeInternal(state, sourceBranchName, mode);
}

function collectLinearCommitsToReplay(
  state: RepoState,
  headId: string,
  ontoId: string
): Commit[] {
  const ontoAncestors = getAncestors(state, ontoId);
  const headAncestors = getAncestors(state, headId);
  const candidates = Array.from(headAncestors)
    .filter((id) => !ontoAncestors.has(id))
    .map((id) => state.commits[id])
    .filter((c): c is Commit => Boolean(c) && !c.isMergeCommit);

  // Sort topologically (parents before children; tie-break by stepCreated)
  const visited = new Set<string>();
  const ordered: Commit[] = [];
  const candidateSet = new Set(candidates.map((c) => c.id));

  function visit(id: string) {
    if (visited.has(id) || !candidateSet.has(id)) return;
    visited.add(id);
    const commit = state.commits[id];
    if (!commit) return;
    for (const parentId of commit.parentIds) {
      visit(parentId);
    }
    ordered.push(commit);
  }

  candidates
    .slice()
    .sort((a, b) => a.stepCreated - b.stepCreated)
    .forEach((c) => visit(c.id));

  return ordered;
}

export function rebaseOnto(
  state: RepoState,
  ontoBranchName: string
): OperationResult {
  if (state.head.type !== "branch") {
    return {
      ok: false,
      error: `HEAD is detached. Switch to or create a branch first before rebasing onto "${ontoBranchName}".`,
    };
  }

  const currentBranchName = state.head.branchName;
  if (currentBranchName === ontoBranchName) {
    return {
      ok: false,
      error: `Cannot rebase "${currentBranchName}" onto itself.`,
    };
  }

  const ontoBranch = state.branches[ontoBranchName];
  if (!ontoBranch) {
    return {
      ok: false,
      error: `Target branch "${ontoBranchName}" does not exist.`,
    };
  }

  const headId = getHeadCommitId(state);
  const ontoId = ontoBranch.targetCommitId;
  const lcaId = findLca(state, headId, ontoId);

  if (headId === ontoId || lcaId === ontoId) {
    return {
      ok: false,
      error: `Already up to date: "${currentBranchName}" already includes all commits from "${ontoBranchName}".`,
    };
  }

  const step = state.stepCounter + 1;
  const next = cloneState(state);
  next.stepCounter = step;

  // Fast-forward rebase when current branch has zero unique commits
  if (lcaId === headId) {
    next.branches[currentBranchName].targetCommitId = ontoId;
    const transition: OperationTransition = {
      id: `op-${step}`,
      kind: "rebase",
      title: `Rebase ${currentBranchName} onto ${ontoBranchName}`,
      cliCommand: `git rebase ${ontoBranchName}`,
      before: state,
      after: next,
      summary: `Fast-forward rebased "${currentBranchName}" from ${getCommitTag(state, headId)} onto "${ontoBranchName}" (${getCommitTag(state, ontoId)}). Since "${currentBranchName}" had no unique commits, nothing needed to be replayed.`,
      highlights: {
        movedRefs: [
          { ref: currentBranchName, fromId: headId, toId: ontoId },
        ],
        createdCommitIds: [],
        supersededCommitIds: [],
        replayedPairs: [],
        newEdges: [],
      },
    };
    return { ok: true, state: next, transition };
  }

  const toReplay = collectLinearCommitsToReplay(state, headId, ontoId);
  if (toReplay.length === 0) {
    return {
      ok: false,
      error: `No linear commits found to replay onto "${ontoBranchName}".`,
    };
  }

  let parentCursor = ontoId;
  let nextNum = next.nextCommitNumber;
  const createdIds: string[] = [];
  const replayedPairs: Array<{ fromId: string; toId: string }> = [];
  const newEdges: Array<{ fromId: string; toId: string }> = [];

  for (let i = 0; i < toReplay.length; i += 1) {
    const orig = toReplay[i];
    const replayedLabel = `${orig.label}'`;
    const replayed = buildCommitNode(
      step,
      nextNum,
      orig.message,
      [parentCursor],
      currentBranchName,
      {
        label: replayedLabel,
        rebasedFromId: orig.id,
      }
    );
    // Guarantee distinct deterministic ID/SHA per replayed item within same step
    replayed.id = `c-${step}-${nextNum}-r${i + 1}`;
    replayed.shortSha = computeShortSha(
      `rebase:${replayed.id}:${parentCursor}:${orig.id}:${orig.message}`
    );

    next.commits[replayed.id] = replayed;
    next.commitOrder.push(replayed.id);
    createdIds.push(replayed.id);
    replayedPairs.push({ fromId: orig.id, toId: replayed.id });
    newEdges.push({ fromId: parentCursor, toId: replayed.id });

    parentCursor = replayed.id;
    nextNum += 1;
  }

  next.nextCommitNumber = nextNum;
  next.branches[currentBranchName].targetCommitId = parentCursor;

  const supersededIds = findNewlyUnreachableIds(state, next);

  const origChainText = toReplay.map((c) => c.label).join(" -> ");
  const newChainText = createdIds
    .map((id) => next.commits[id]?.label ?? id)
    .join(" -> ");

  const transition: OperationTransition = {
    id: `op-${step}`,
    kind: "rebase",
    title: `Rebase ${currentBranchName} onto ${ontoBranchName}`,
    cliCommand: `git rebase ${ontoBranchName}`,
    before: state,
    after: next,
    summary: `Replayed ${toReplay.length} commit(s) (${origChainText}) onto "${ontoBranchName}" (${getCommitTag(state, ontoId)}), creating brand-new commits (${newChainText}) with new SHAs and linear history. Original commits are superseded.`,
    highlights: {
      movedRefs: [
        { ref: currentBranchName, fromId: headId, toId: parentCursor },
      ],
      createdCommitIds: createdIds,
      supersededCommitIds: supersededIds,
      replayedPairs,
      newEdges,
    },
  };

  return { ok: true, state: next, transition };
}

export function previewOperation(
  state: RepoState,
  intent: OperationIntent
): OperationPreview {
  let result: OperationResult;

  switch (intent.kind) {
    case "commit":
      result = commitChanges(state, intent.message);
      break;
    case "branch-create":
      result = createBranch(state, intent.name, intent.checkoutNow);
      break;
    case "checkout-branch":
      result = checkoutBranch(state, intent.branchName);
      break;
    case "checkout-commit":
      result = checkoutCommit(state, intent.commitId);
      break;
    case "branch-delete":
      result = deleteBranch(state, intent.branchName);
      break;
    case "merge":
      result = analyzeMergeInternal(state, intent.sourceBranch, intent.mode);
      break;
    case "rebase":
      result = rebaseOnto(state, intent.ontoBranch);
      break;
  }

  if (!result.ok) {
    const cliFallback =
      intent.kind === "merge"
        ? `git merge ${intent.mode === "3way" ? "--no-ff " : ""}${intent.sourceBranch}`
        : intent.kind === "rebase"
          ? `git rebase ${intent.ontoBranch}`
          : intent.kind === "branch-delete"
            ? `git branch -d ${intent.branchName}`
            : intent.kind === "checkout-branch"
              ? `git checkout ${intent.branchName}`
              : intent.kind === "checkout-commit"
                ? `git checkout ${state.commits[intent.commitId]?.shortSha ?? intent.commitId}`
                : intent.kind === "branch-create"
                  ? `${intent.checkoutNow ? "git checkout -b" : "git branch"} ${intent.name || "<branch>"}`
                  : "git commit";

    return {
      intent,
      valid: false,
      disabledReason: result.error,
      title: "Operation unavailable",
      cliCommand: cliFallback,
      explanation: result.error,
      ghostCommits: [],
      ghostEdges: [],
      replayedPairs: [],
      fadedCommitIds: [],
      movedRefs: [],
    };
  }

  const { transition } = result;
  const ghostCommits = transition.highlights.createdCommitIds
    .map((id) => transition.after.commits[id])
    .filter((c): c is Commit => Boolean(c));

  return {
    intent,
    valid: true,
    title: transition.title,
    cliCommand: transition.cliCommand,
    explanation: transition.summary,
    previewState: transition.after,
    ghostCommits,
    ghostEdges: transition.highlights.newEdges,
    replayedPairs: transition.highlights.replayedPairs,
    fadedCommitIds: transition.highlights.supersededCommitIds,
    movedRefs: transition.highlights.movedRefs,
  };
}
