import { describe, expect, it } from "vitest";
import {
  checkoutBranch,
  commitChanges,
  deleteBranch,
  mergeBranch,
  previewOperation,
  rebaseOnto,
} from "../engine";
import { computeGraphLayout } from "../layout";
import { SCENARIO_PRESETS, getPresetById } from "../presets";

describe("git graph layout", () => {
  it("lays out every preset with parents strictly left of children and zero coordinate collisions", () => {
    for (const preset of SCENARIO_PRESETS) {
      const layout = computeGraphLayout(preset.initialState, { showOrphaned: true });
      const byId = new Map(layout.nodes.map((n) => [n.commit.id, n]));
      const coords = new Set<string>();

      for (const node of layout.nodes) {
        const key = `${Math.round(node.x)}:${Math.round(node.y)}`;
        expect(coords.has(key)).toBe(false);
        coords.add(key);

        for (const parentId of node.commit.parentIds) {
          const parent = byId.get(parentId);
          expect(parent).toBeDefined();
          if (parent) {
            expect(parent.x).toBeLessThan(node.x);
          }
        }
      }
    }
  });

  it("avoids collisions when rebased live commits and superseded commits coexist", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    const rebased = rebaseOnto(diverged, "main");
    expect(rebased.ok).toBe(true);
    if (!rebased.ok) return;

    const layout = computeGraphLayout(rebased.state, { showOrphaned: true });
    const coords = new Set<string>();
    for (const node of layout.nodes) {
      const key = `${Math.round(node.x)}:${Math.round(node.y)}`;
      expect(coords.has(key)).toBe(false);
      coords.add(key);
    }

    const replayEdges = layout.edges.filter((e) => e.kind === "replay");
    expect(replayEdges).toHaveLength(2);
  });

  it("avoids collisions and guarantees >=110px vertical clearance during ghost preview of rebase", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    const preview = previewOperation(diverged, {
      kind: "rebase",
      ontoBranch: "main",
    });
    const layout = computeGraphLayout(diverged, { preview, showOrphaned: true });

    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        const a = layout.nodes[i];
        const b = layout.nodes[j];
        if (Math.abs(a.x - b.x) < 1) {
          expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(110);
        }
      }
    }
    expect(layout.nodes.some((n) => n.isGhost)).toBe(true);
  });

  it("keeps existing node coordinates identical across preview, rebase execution, and branch deletion", () => {
    const diverged = getPresetById("diverged-branches").initialState;
    const beforeLayout = computeGraphLayout(diverged, { showOrphaned: true });
    const preview = previewOperation(diverged, {
      kind: "rebase",
      ontoBranch: "main",
    });
    const previewLayout = computeGraphLayout(diverged, {
      preview,
      showOrphaned: true,
    });
    const rebased = rebaseOnto(diverged, "main");
    expect(rebased.ok).toBe(true);
    if (!rebased.ok) return;
    const afterLayout = computeGraphLayout(rebased.state, {
      showOrphaned: true,
    });

    const coordMap = (nodes: typeof beforeLayout.nodes) =>
      new Map(nodes.map((n) => [n.commit.id, { x: n.x, y: n.y }]));

    const beforeCoords = coordMap(beforeLayout.nodes);
    const previewCoords = coordMap(previewLayout.nodes);
    const afterCoords = coordMap(afterLayout.nodes);

    // Original commits C1..C4 stay at the exact same coordinates
    for (const [id, pos] of beforeCoords.entries()) {
      expect(previewCoords.get(id)).toEqual(pos);
      expect(afterCoords.get(id)).toEqual(pos);
    }

    // Rebased commits C3'/C4' match their ghost preview positions identically
    const ghostRebased = previewLayout.nodes.filter((n) => n.isGhost);
    const appliedRebased = afterLayout.nodes.filter((n) => n.commit.rebasedFromId);
    expect(ghostRebased).toHaveLength(2);
    expect(appliedRebased).toHaveLength(2);
    for (let i = 0; i < 2; i += 1) {
      expect({ x: appliedRebased[i].x, y: appliedRebased[i].y }).toEqual({
        x: ghostRebased[i].x,
        y: ghostRebased[i].y,
      });
    }

    // Deleting an earlier branch in Multi-Branch Sprint keeps remaining branch nodes in place
    const multi = getPresetById("multi-branch-sprint").initialState;
    const multiBefore = computeGraphLayout(multi, { showOrphaned: true });
    const switched = checkoutBranch(multi, "main");
    expect(switched.ok).toBe(true);
    if (!switched.ok) return;
    const merged = mergeBranch(switched.state, "release", "ff");
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    const deleted = deleteBranch(merged.state, "release");
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    const committed = commitChanges(deleted.state, "Continue on main");
    expect(committed.ok).toBe(true);
    if (!committed.ok) return;

    const multiAfterCoords = coordMap(
      computeGraphLayout(committed.state, { showOrphaned: true }).nodes
    );
    for (const n of multiBefore.nodes) {
      expect(multiAfterCoords.get(n.commit.id)).toEqual({ x: n.x, y: n.y });
    }
  });
});
