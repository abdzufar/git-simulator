import { computeShortSha } from "./engine";
import type {
  Commit,
  OperationTransition,
  RepoState,
  ScenarioPreset,
} from "./types";

function makeCommit(
  id: string,
  label: string,
  message: string,
  parentIds: string[],
  createdOnBranch: string,
  stepCreated: number,
  isMergeCommit = false
): Commit {
  return {
    id,
    shortSha: computeShortSha(`${id}:${parentIds.join(",")}:${message}`),
    label,
    message,
    parentIds,
    createdOnBranch,
    stepCreated,
    isMergeCommit,
  };
}

function makeInitTransition(
  presetId: string,
  title: string,
  summary: string,
  state: RepoState
): OperationTransition {
  return {
    id: `init-${presetId}`,
    kind: "init",
    title,
    cliCommand: "git log --oneline --graph --all",
    before: state,
    after: state,
    summary,
    highlights: {
      movedRefs: [],
      createdCommitIds: [],
      supersededCommitIds: [],
      replayedPairs: [],
      newEdges: [],
    },
  };
}

function buildDivergedPreset(): ScenarioPreset {
  const c1 = makeCommit("c1", "C1", "Initial project setup", [], "main", 1);
  const c2 = makeCommit("c2", "C2", "Add auth guard", ["c1"], "main", 2);
  const c3 = makeCommit("c3", "C3", "Draft login form", ["c1"], "feature", 3);
  const c4 = makeCommit("c4", "C4", "Validate form inputs", ["c3"], "feature", 4);

  const initialState: RepoState = {
    commits: { c1, c2, c3, c4 },
    commitOrder: ["c1", "c2", "c3", "c4"],
    branches: {
      main: { name: "main", targetCommitId: "c2", colorSlot: "cobalt" },
      feature: { name: "feature", targetCommitId: "c4", colorSlot: "vermilion" },
    },
    branchOrder: ["main", "feature"],
    head: { type: "branch", branchName: "feature" },
    stepCounter: 4,
    nextCommitNumber: 5,
  };

  return {
    id: "diverged-branches",
    name: "Diverged Branches",
    shortLabel: "Diverged",
    description:
      "main (C2) and feature (C3 -> C4) have diverged after C1. Compare 3-Way Merge vs. Rebase onto main.",
    suggestedNext:
      'Hover or click "Rebase onto main" vs. "3-Way Merge" to compare linear history rewrite against a 2-parent merge commit.',
    initialState,
    initialTransition: makeInitTransition(
      "diverged-branches",
      "Loaded Diverged Branches",
      'Both main and feature have unique commits since C1. Fast-forward is blocked—try "Rebase onto main", then Undo and try "3-Way Merge".',
      initialState
    ),
  };
}

function buildFastForwardPreset(): ScenarioPreset {
  const c1 = makeCommit("c1", "C1", "Initial project setup", [], "main", 1);
  const c2 = makeCommit("c2", "C2", "Configure routing", ["c1"], "main", 2);
  const c3 = makeCommit("c3", "C3", "Build sidebar panel", ["c2"], "feature", 3);
  const c4 = makeCommit("c4", "C4", "Add keyboard shortcuts", ["c3"], "feature", 4);

  const initialState: RepoState = {
    commits: { c1, c2, c3, c4 },
    commitOrder: ["c1", "c2", "c3", "c4"],
    branches: {
      main: { name: "main", targetCommitId: "c2", colorSlot: "cobalt" },
      feature: { name: "feature", targetCommitId: "c4", colorSlot: "vermilion" },
    },
    branchOrder: ["main", "feature"],
    head: { type: "branch", branchName: "main" },
    stepCounter: 4,
    nextCommitNumber: 5,
  };

  return {
    id: "fast-forward-ready",
    name: "Fast-Forward Ready",
    shortLabel: "Fast-Forward",
    description:
      "HEAD is on main (C2) while feature moved ahead (C3 -> C4). main has not diverged yet.",
    suggestedNext:
      'Try "Fast-Forward Merge" (slides main to C4) vs. "Merge (--no-ff)", or create a commit on main first to see why fast-forward becomes blocked.',
    initialState,
    initialTransition: makeInitTransition(
      "fast-forward-ready",
      "Loaded Fast-Forward Ready",
      "main has zero new commits since feature branched at C2. Fast-Forward slides main directly to C4 with no merge commit.",
      initialState
    ),
  };
}

function buildDetachedHeadPreset(): ScenarioPreset {
  const c1 = makeCommit("c1", "C1", "Initial project setup", [], "main", 1);
  const c2 = makeCommit("c2", "C2", "Core graph layout", ["c1"], "main", 2);
  const c3 = makeCommit("c3", "C3", "Add legend bar", ["c2"], "main", 3);
  const c4 = makeCommit("c4", "C4", "Experimental zoom tweak", ["c2"], "detached", 4);

  const initialState: RepoState = {
    commits: { c1, c2, c3, c4 },
    commitOrder: ["c1", "c2", "c3", "c4"],
    branches: {
      main: { name: "main", targetCommitId: "c3", colorSlot: "cobalt" },
    },
    branchOrder: ["main"],
    head: { type: "detached", commitId: "c4" },
    stepCounter: 4,
    nextCommitNumber: 5,
  };

  return {
    id: "detached-head",
    name: "Detached HEAD Rescue",
    shortLabel: "Detached HEAD",
    description:
      "HEAD points directly to commit C4 with no branch ref attached. Switching back to main would leave C4 orphaned.",
    suggestedNext:
      'Click "Create Branch from Detached HEAD" to save C4, or switch to main to see C4 become unreachable.',
    initialState,
    initialTransition: makeInitTransition(
      "detached-head",
      "Loaded Detached HEAD Rescue",
      "HEAD is pointing directly at C4 without a branch. Create a branch here to keep C4 safe, or switch to main to watch C4 become orphaned.",
      initialState
    ),
  };
}

function buildMultiBranchPreset(): ScenarioPreset {
  const c1 = makeCommit("c1", "C1", "Initial project setup", [], "main", 1);
  const c2 = makeCommit("c2", "C2", "Ship v1 core", ["c1"], "main", 2);
  const c3 = makeCommit("c3", "C3", "Patch header spacing", ["c2"], "release", 3);
  const c4 = makeCommit("c4", "C4", "Prototype nav drawer", ["c2"], "feature/nav", 4);
  const c5 = makeCommit("c5", "C5", "Polish mobile menu", ["c4"], "feature/nav", 5);

  const initialState: RepoState = {
    commits: { c1, c2, c3, c4, c5 },
    commitOrder: ["c1", "c2", "c3", "c4", "c5"],
    branches: {
      main: { name: "main", targetCommitId: "c2", colorSlot: "cobalt" },
      release: { name: "release", targetCommitId: "c3", colorSlot: "teal" },
      "feature/nav": {
        name: "feature/nav",
        targetCommitId: "c5",
        colorSlot: "vermilion",
      },
    },
    branchOrder: ["main", "release", "feature/nav"],
    head: { type: "branch", branchName: "feature/nav" },
    stepCounter: 5,
    nextCommitNumber: 6,
  };

  return {
    id: "multi-branch-sprint",
    name: "Multi-Branch Sprint",
    shortLabel: "Multi-Branch",
    description:
      "Three branches (main, release, feature/nav) ready to practice switching, rebasing, merging, and deleting merged branches.",
    suggestedNext:
      "Switch between branches or rebase feature/nav onto release, then clean up merged branch pointers.",
    initialState,
    initialTransition: makeInitTransition(
      "multi-branch-sprint",
      "Loaded Multi-Branch Sprint",
      "main, release, and feature/nav share ancestor C2. Try switching HEAD between branches, merging release into main, or rebasing feature/nav.",
      initialState
    ),
  };
}

function buildCleanPreset(): ScenarioPreset {
  const c1 = makeCommit("c1", "C1", "Initial commit", [], "main", 1);

  const initialState: RepoState = {
    commits: { c1 },
    commitOrder: ["c1"],
    branches: {
      main: { name: "main", targetCommitId: "c1", colorSlot: "cobalt" },
    },
    branchOrder: ["main"],
    head: { type: "branch", branchName: "main" },
    stepCounter: 1,
    nextCommitNumber: 2,
  };

  return {
    id: "clean-start",
    name: "Blank Repo",
    shortLabel: "Blank Repo",
    description: "Single initial commit on main so you can build any commit tree from scratch.",
    suggestedNext: "Add commits on main or create a new branch to experiment freely.",
    initialState,
    initialTransition: makeInitTransition(
      "clean-start",
      "Initialized Blank Repo",
      "Started with initial commit C1 on main. Add commits or create branches to build your own experiment.",
      initialState
    ),
  };
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  buildDivergedPreset(),
  buildFastForwardPreset(),
  buildDetachedHeadPreset(),
  buildMultiBranchPreset(),
  buildCleanPreset(),
];

export const DEFAULT_PRESET = SCENARIO_PRESETS[0];

export function getPresetById(id: string): ScenarioPreset {
  return SCENARIO_PRESETS.find((preset) => preset.id === id) ?? DEFAULT_PRESET;
}
