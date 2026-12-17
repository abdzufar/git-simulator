export type BranchColorSlot = "cobalt" | "vermilion" | "teal" | "plum" | "amber";

export interface Commit {
  id: string;
  shortSha: string;
  label: string;
  message: string;
  parentIds: string[];
  createdOnBranch: string;
  stepCreated: number;
  isMergeCommit?: boolean;
  rebasedFromId?: string;
}

export interface Branch {
  name: string;
  targetCommitId: string;
  colorSlot: BranchColorSlot;
}

export type HeadState =
  | { type: "branch"; branchName: string }
  | { type: "detached"; commitId: string };

export interface RepoState {
  commits: Record<string, Commit>;
  commitOrder: string[];
  branches: Record<string, Branch>;
  branchOrder: string[];
  head: HeadState;
  stepCounter: number;
  nextCommitNumber: number;
}

export type OperationKind =
  | "init"
  | "commit"
  | "branch-create"
  | "checkout-branch"
  | "checkout-commit"
  | "branch-delete"
  | "merge-ff"
  | "merge-3way"
  | "rebase";

export interface RefMovement {
  ref: string;
  fromId: string;
  toId: string;
}

export interface TransitionHighlights {
  movedRefs: RefMovement[];
  createdCommitIds: string[];
  supersededCommitIds: string[];
  replayedPairs: Array<{ fromId: string; toId: string }>;
  newEdges: Array<{ fromId: string; toId: string }>;
}

export interface OperationTransition {
  id: string;
  kind: OperationKind;
  title: string;
  cliCommand: string;
  before: RepoState;
  after: RepoState;
  summary: string;
  highlights: TransitionHighlights;
}

export type OperationResult =
  | {
      ok: true;
      state: RepoState;
      transition: OperationTransition;
    }
  | {
      ok: false;
      error: string;
    };

export type OperationIntent =
  | { kind: "commit"; message?: string }
  | { kind: "branch-create"; name: string; checkoutNow: boolean }
  | { kind: "checkout-branch"; branchName: string }
  | { kind: "checkout-commit"; commitId: string }
  | { kind: "branch-delete"; branchName: string }
  | { kind: "merge"; sourceBranch: string; mode: "ff" | "3way" }
  | { kind: "rebase"; ontoBranch: string };

export interface OperationPreview {
  intent: OperationIntent;
  valid: boolean;
  disabledReason?: string;
  title: string;
  cliCommand: string;
  explanation: string;
  previewState?: RepoState;
  ghostCommits: Commit[];
  ghostEdges: Array<{ fromId: string; toId: string }>;
  replayedPairs: Array<{ fromId: string; toId: string }>;
  fadedCommitIds: string[];
  movedRefs: RefMovement[];
}

export interface ScenarioPreset {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  suggestedNext: string;
  initialState: RepoState;
  initialTransition: OperationTransition;
}
