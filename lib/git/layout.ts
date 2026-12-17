import {
  getBranchReachableCommitIds,
  getHeadCommitId,
  getReachableCommitIds,
} from "./engine";
import type {
  Branch,
  BranchColorSlot,
  Commit,
  OperationPreview,
  RepoState,
} from "./types";

export interface PositionedNode {
  commit: Commit;
  x: number;
  y: number;
  col: number;
  lane: number;
  colorSlot: BranchColorSlot;
  isReachable: boolean;
  isBranchAnchored: boolean;
  isHeadCommit: boolean;
  isGhost: boolean;
  isFadedPreview: boolean;
  branchesHere: Branch[];
}

export interface PositionedEdge {
  id: string;
  fromId: string;
  toId: string;
  d: string;
  colorSlot: BranchColorSlot;
  kind: "normal" | "merge-secondary" | "ghost" | "replay";
}

export interface GraphLayout {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  width: number;
  height: number;
  paddingX: number;
  paddingY: number;
}

const COL_SPACING = 156;
const LANE_SPACING = 124;
const PADDING_X = 96;
const PADDING_Y = 116;

function resolveBranchColorMap(state: RepoState): Map<string, BranchColorSlot> {
  const map = new Map<string, BranchColorSlot>();
  for (const name of state.branchOrder) {
    const b = state.branches[name];
    if (b) map.set(name, b.colorSlot);
  }
  return map;
}

function buildCubicPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(36, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function buildReplayArcPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  if (Math.abs(y1 - y2) < 2) {
    const midX = (x1 + x2) / 2;
    return `M ${x1} ${y1} Q ${midX} ${y1 - 36}, ${x2} ${y2}`;
  }
  const dx = Math.max(42, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function computeGraphLayout(
  state: RepoState,
  options?: {
    preview?: OperationPreview | null;
    showOrphaned?: boolean;
  }
): GraphLayout {
  const showOrphaned = options?.showOrphaned ?? true;
  const preview = options?.preview?.valid ? options.preview : null;

  const reachableAll = getReachableCommitIds(state);
  const branchAnchored = getBranchReachableCommitIds(state);
  const headCommitId = getHeadCommitId(state);

  const visibleBaseIds = state.commitOrder.filter(
    (id) => showOrphaned || reachableAll.has(id)
  );
  const ghostCommits = preview?.ghostCommits ?? [];
  const fadedSet = new Set(preview?.fadedCommitIds ?? []);

  // Build combined commit lookup including ghosts for topological column calculation
  const allCommits: Record<string, Commit> = {};
  for (const id of visibleBaseIds) {
    if (state.commits[id]) allCommits[id] = state.commits[id];
  }
  for (const g of ghostCommits) {
    allCommits[g.id] = g;
  }

  // Topological column assignment (parents strictly left of children)
  const colMap = new Map<string, number>();
  function getCol(id: string): number {
    const cached = colMap.get(id);
    if (cached !== undefined) return cached;
    const commit = allCommits[id];
    if (!commit || commit.parentIds.length === 0) {
      colMap.set(id, 0);
      return 0;
    }
    let maxParentCol = -1;
    for (const parentId of commit.parentIds) {
      if (allCommits[parentId]) {
        maxParentCol = Math.max(maxParentCol, getCol(parentId));
      }
    }
    const col = maxParentCol + 1;
    colMap.set(id, col);
    return col;
  }

  for (const id of Object.keys(allCommits)) {
    getCol(id);
  }

  // Assign stable branch lanes in chronological commit creation order so
  // deleting or adding a branch never shifts existing branches' lanes.
  const branchLaneMap = new Map<string, number>();
  branchLaneMap.set("main", 0);
  let nextLaneIndex = 1;

  for (const id of state.commitOrder) {
    const c = state.commits[id];
    if (!c) continue;
    if (c.createdOnBranch !== "detached" && !branchLaneMap.has(c.createdOnBranch)) {
      branchLaneMap.set(c.createdOnBranch, nextLaneIndex++);
    }
  }
  for (const name of state.branchOrder) {
    if (!branchLaneMap.has(name)) {
      branchLaneMap.set(name, nextLaneIndex++);
    }
  }

  // Map branches per commit (accounting for ghost preview pointer moves)
  const effectiveBranches: Branch[] = state.branchOrder
    .map((name) => state.branches[name])
    .filter((b): b is Branch => Boolean(b));

  const branchesByCommit = new Map<string, Branch[]>();
  for (const branch of effectiveBranches) {
    const moved = preview?.movedRefs.find((r) => r.ref === branch.name);
    const targetId = moved ? moved.toId : branch.targetCommitId;
    const list = branchesByCommit.get(targetId) ?? [];
    list.push(branch);
    branchesByCommit.set(targetId, list);
  }

  const branchColors = resolveBranchColorMap(state);

  // Determine preferred lane per commit with minimum vertical separation >= 0.95 lanes
  const occupiedLanesByCol = new Map<number, number[]>();
  const laneMap = new Map<string, number>();

  function hasLaneCollision(col: number, candidate: number): boolean {
    const used = occupiedLanesByCol.get(col) ?? [];
    return used.some((lane) => Math.abs(lane - candidate) < 0.95);
  }

  function claimLane(
    id: string,
    col: number,
    preferredLane: number,
    stepOffset: number
  ) {
    let candidate = Math.max(0, preferredLane);
    while (hasLaneCollision(col, candidate)) {
      candidate += stepOffset;
    }
    const list = occupiedLanesByCol.get(col) ?? [];
    list.push(candidate);
    occupiedLanesByCol.set(col, list);
    laneMap.set(id, candidate);
    return candidate;
  }

  function resolvePreferredLane(commit: Commit): number {
    const primaryParentId = commit.parentIds[0];
    const primaryParent = primaryParentId ? allCommits[primaryParentId] : undefined;
    const parentLane = primaryParentId ? laneMap.get(primaryParentId) : undefined;

    // Rebased commits replay along the target base's lane (consistent across preview & apply)
    if (commit.rebasedFromId && parentLane !== undefined) {
      return parentLane;
    }

    // Commits continuing the same branch as their parent stay on the parent's current lane
    if (
      primaryParent &&
      parentLane !== undefined &&
      primaryParent.createdOnBranch === commit.createdOnBranch
    ) {
      return parentLane;
    }

    // Detached commits step cleanly off their parent rather than shifting with branch count
    if (commit.createdOnBranch === "detached") {
      return (parentLane ?? 0) + 1;
    }

    return branchLaneMap.get(commit.createdOnBranch) ?? ((parentLane ?? 0) + 1);
  }

  // Pass 1: Place all existing visible commits in exact chronological commitOrder
  // so previewing, fading, or subsequent commits never move existing nodes.
  for (const id of visibleBaseIds) {
    const c = state.commits[id];
    if (!c) continue;
    const col = colMap.get(id) ?? 0;
    claimLane(id, col, resolvePreferredLane(c), 1);
  }

  // Pass 2: Place ghost preview commits using the exact same lane rules as real commits
  for (const g of ghostCommits) {
    const col = colMap.get(g.id) ?? 0;
    claimLane(g.id, col, resolvePreferredLane(g), 1);
  }

  // Compute bounding box anchored cleanly from y = PADDING_Y (lane 0)
  let maxCol = 0;
  let maxLane = 0;
  for (const [id, col] of colMap.entries()) {
    maxCol = Math.max(maxCol, col);
    const lane = laneMap.get(id) ?? 0;
    maxLane = Math.max(maxLane, lane);
  }

  const normalizedY = (lane: number) => PADDING_Y + lane * LANE_SPACING;
  const normalizedX = (col: number) => PADDING_X + col * COL_SPACING;

  const nodes: PositionedNode[] = [];
  const nodeMap = new Map<string, PositionedNode>();

  const activeBranchName =
    state.head.type === "branch" ? state.head.branchName : null;
  const effectiveHeadMove = preview?.movedRefs.find((r) => r.ref === "HEAD");
  const effectiveHeadCommitId = effectiveHeadMove
    ? effectiveHeadMove.toId
    : preview && activeBranchName
      ? (preview.movedRefs.find((r) => r.ref === activeBranchName)?.toId ??
        headCommitId)
      : headCommitId;

  const pushNode = (commit: Commit, isGhost: boolean) => {
    const col = colMap.get(commit.id) ?? 0;
    const lane = laneMap.get(commit.id) ?? 0;
    const x = normalizedX(col);
    const y = normalizedY(lane);
    const isReachable = isGhost || reachableAll.has(commit.id);
    const isBranchAnchored = isGhost || branchAnchored.has(commit.id);
    const colorSlot: BranchColorSlot =
      commit.createdOnBranch === "detached"
        ? "amber"
        : (branchColors.get(commit.createdOnBranch) ?? "cobalt");

    const node: PositionedNode = {
      commit,
      x,
      y,
      col,
      lane,
      colorSlot,
      isReachable,
      isBranchAnchored,
      isHeadCommit: commit.id === effectiveHeadCommitId,
      isGhost,
      isFadedPreview: fadedSet.has(commit.id),
      branchesHere: branchesByCommit.get(commit.id) ?? [],
    };
    nodes.push(node);
    nodeMap.set(commit.id, node);
  };

  for (const id of visibleBaseIds) {
    const c = state.commits[id];
    if (c) pushNode(c, false);
  }
  for (const g of ghostCommits) {
    pushNode(g, true);
  }

  const edges: PositionedEdge[] = [];

  // Parent -> child edges
  for (const node of nodes) {
    node.commit.parentIds.forEach((parentId, idx) => {
      const parentNode = nodeMap.get(parentId);
      if (!parentNode) return;
      const kind: PositionedEdge["kind"] = node.isGhost
        ? "ghost"
        : idx > 0
          ? "merge-secondary"
          : "normal";
      edges.push({
        id: `e:${parentId}->${node.commit.id}`,
        fromId: parentId,
        toId: node.commit.id,
        d: buildCubicPath(parentNode.x, parentNode.y, node.x, node.y),
        colorSlot: idx > 0 ? parentNode.colorSlot : node.colorSlot,
        kind,
      });
    });

    // Existing persisted rebase replay arcs (C3 ⇢ C3')
    if (!node.isGhost && node.commit.rebasedFromId) {
      const origNode = nodeMap.get(node.commit.rebasedFromId);
      if (origNode) {
        edges.push({
          id: `replay:${origNode.commit.id}->${node.commit.id}`,
          fromId: origNode.commit.id,
          toId: node.commit.id,
          d: buildReplayArcPath(origNode.x, origNode.y, node.x, node.y),
          colorSlot: node.colorSlot,
          kind: "replay",
        });
      }
    }
  }

  // Ghost preview replay arcs
  if (preview) {
    for (const pair of preview.replayedPairs) {
      const fromNode = nodeMap.get(pair.fromId);
      const toNode = nodeMap.get(pair.toId);
      if (fromNode && toNode) {
        edges.push({
          id: `ghost-replay:${pair.fromId}->${pair.toId}`,
          fromId: pair.fromId,
          toId: pair.toId,
          d: buildReplayArcPath(fromNode.x, fromNode.y, toNode.x, toNode.y),
          colorSlot: toNode.colorSlot,
          kind: "replay",
        });
      }
    }
  }

  const width = Math.max(540, PADDING_X * 2 + maxCol * COL_SPACING);
  const height = Math.max(296, PADDING_Y + maxLane * LANE_SPACING + 96);

  return {
    nodes,
    edges,
    width,
    height,
    paddingX: PADDING_X,
    paddingY: PADDING_Y,
  };
}
