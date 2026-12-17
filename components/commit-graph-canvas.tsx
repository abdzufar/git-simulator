"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { computeGraphLayout, type PositionedNode } from "@/lib/git/layout";
import type {
  Branch,
  BranchColorSlot,
  OperationPreview,
  OperationTransition,
  RepoState,
} from "@/lib/git/types";
import { ZoomInIcon, ZoomOutIcon } from "./icons";

export interface CommitGraphCanvasHandle {
  resetCamera: () => void;
}

interface CommitGraphCanvasProps {
  repoState: RepoState;
  baselineState: RepoState;
  cameraResetKey: string;
  preview: OperationPreview | null;
  showOrphaned: boolean;
  selectedCommitId: string | null;
  onSelectCommit: (commitId: string | null) => void;
  scenarioPrompt: string;
  canToggleBeforeAfter: boolean;
  viewSnapshot: "after" | "before";
  onChangeViewSnapshot: (mode: "after" | "before") => void;
  lastActionTitle: string;
  recentTransition: OperationTransition | null;
  resetPulseToken: number;
}

const SLOT_COLOR_VAR: Record<BranchColorSlot, string> = {
  cobalt: "var(--branch-cobalt)",
  vermilion: "var(--branch-vermilion)",
  teal: "var(--branch-teal)",
  plum: "var(--branch-plum)",
  amber: "var(--branch-amber)",
};

const SLOT_SOFT_VAR: Record<BranchColorSlot, string> = {
  cobalt: "var(--branch-cobalt-soft)",
  vermilion: "var(--branch-vermilion-soft)",
  teal: "var(--branch-teal-soft)",
  plum: "var(--branch-plum-soft)",
  amber: "var(--branch-amber-soft)",
};

const NODE_RADIUS = 20;

export const CommitGraphCanvas = forwardRef<
  CommitGraphCanvasHandle,
  CommitGraphCanvasProps
>(function CommitGraphCanvas(
  {
    repoState,
    baselineState,
    cameraResetKey,
    preview,
    showOrphaned,
    selectedCommitId,
    onSelectCommit,
    scenarioPrompt,
    canToggleBeforeAfter,
    viewSnapshot,
    onChangeViewSnapshot,
    lastActionTitle,
    recentTransition,
    resetPulseToken,
  },
  ref
) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(
    null
  );
  const [cameraReady, setCameraReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [fitOverride, setFitOverride] = useState<{
    key: string;
    width: number;
    height: number;
  } | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      resetCamera: () => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        setFitOverride(null);
      },
    }),
    []
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let rafId = 0;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        setStageSize((prev) =>
          prev &&
          Math.abs(prev.width - width) < 0.5 &&
          Math.abs(prev.height - height) < 0.5
            ? prev
            : { width, height }
        );
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => setCameraReady(true));
      }
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const baselineLayout = useMemo(
    () => computeGraphLayout(baselineState, { showOrphaned: true }),
    [baselineState]
  );

  const layout = useMemo(
    () =>
      computeGraphLayout(repoState, {
        preview: viewSnapshot === "after" ? preview : null,
        showOrphaned,
      }),
    [repoState, preview, showOrphaned, viewSnapshot]
  );

  const cameraBox =
    fitOverride && fitOverride.key === cameraResetKey
      ? fitOverride
      : { width: baselineLayout.width, height: baselineLayout.height };

  const activeCameraZoom =
    fitOverride && fitOverride.key === cameraResetKey ? zoom : zoom;
  const activeCameraPan = pan;

  const activePreview = viewSnapshot === "after" && preview?.valid ? preview : null;

  const isDetachedEffective = activePreview
    ? activePreview.previewState?.head.type === "detached"
    : repoState.head.type === "detached";

  const attachedHeadBranch = activePreview
    ? activePreview.previewState?.head.type === "branch"
      ? activePreview.previewState.head.branchName
      : null
    : repoState.head.type === "branch"
      ? repoState.head.branchName
      : null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-commit-node='true'], button, select")) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current?.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (!dragRef.current.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      dragRef.current.moved = true;
      setIsDragging(true);
    }
    if (dragRef.current.moved) {
      setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
    }
  };

  const handlePointerUp = () => {
    if (dragRef.current && !dragRef.current.moved) {
      onSelectCommit(null);
    }
    dragRef.current = null;
    setIsDragging(false);
  };

  const resetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setFitOverride({
      key: cameraResetKey,
      width: layout.width,
      height: layout.height,
    });
  };

  const safeTop = stageSize && stageSize.width < 640 ? 138 : 64;
  const safeBottom = 8;
  const baseScale = stageSize
    ? Math.min(
        1,
        (stageSize.width - 24) / cameraBox.width,
        (stageSize.height - safeTop - safeBottom) / cameraBox.height
      )
    : 1;
  const effectiveScale = Math.max(0.35, baseScale) * activeCameraZoom;
  const worldOriginX = stageSize
    ? stageSize.width / 2 - (cameraBox.width / 2) * effectiveScale + activeCameraPan.x
    : 0;
  const worldOriginY = stageSize
    ? safeTop +
      (stageSize.height - safeTop - safeBottom) / 2 -
      (cameraBox.height / 2) * effectiveScale +
      activeCameraPan.y
    : 0;

  const recentCreatedSet = useMemo(
    () => new Set(recentTransition?.highlights.createdCommitIds ?? []),
    [recentTransition]
  );

  const recentEdgeSet = useMemo(() => {
    const set = new Set<string>();
    for (const e of recentTransition?.highlights.newEdges ?? []) {
      set.add(`e:${e.fromId}->${e.toId}`);
    }
    for (const r of recentTransition?.highlights.replayedPairs ?? []) {
      set.add(`replay:${r.fromId}->${r.toId}`);
    }
    return set;
  }, [recentTransition]);

  const branchBadges = useMemo(() => {
    const badgeHeight = 22;
    const badgeGap = 5;
    const items: Array<{
      key: string;
      x: number;
      y: number;
      stemLength: number;
      label: string;
      colorSlot: BranchColorSlot;
      isActive: boolean;
      isDetachedHead: boolean;
    }> = [];

    for (const node of layout.nodes) {
      node.branchesHere.forEach((branch: Branch, idx: number) => {
        const isActive = branch.name === attachedHeadBranch;
        const label = isActive ? `HEAD → ${branch.name}` : branch.name;
        const yOffset = -(NODE_RADIUS + 16 + idx * (badgeHeight + badgeGap));
        items.push({
          key: `branch-pill-${branch.name}`,
          x: node.x,
          y: node.y + yOffset,
          stemLength: idx === 0 ? -yOffset - NODE_RADIUS - badgeHeight / 2 : 0,
          label,
          colorSlot: branch.colorSlot,
          isActive,
          isDetachedHead: false,
        });
      });

      if (node.isHeadCommit && isDetachedEffective) {
        const yOffset = -(
          NODE_RADIUS +
          16 +
          node.branchesHere.length * (badgeHeight + badgeGap)
        );
        items.push({
          key: "detached-head-pill",
          x: node.x,
          y: node.y + yOffset,
          stemLength:
            node.branchesHere.length === 0
              ? -yOffset - NODE_RADIUS - badgeHeight / 2
              : 0,
          label: "HEAD (detached)",
          colorSlot: "amber",
          isActive: true,
          isDetachedHead: true,
        });
      }
    }
    return items;
  }, [layout.nodes, attachedHeadBranch, isDetachedEffective]);

  const renderNodeAriaLabel = (node: PositionedNode): string => {
    const parts = [
      `Commit ${node.commit.label}`,
      `SHA ${node.commit.shortSha}`,
      node.commit.message,
    ];
    if (node.commit.isMergeCommit) parts.push("merge commit");
    if (node.branchesHere.length > 0) {
      parts.push(
        `branches: ${node.branchesHere.map((b) => b.name).join(", ")}`
      );
    }
    if (node.isHeadCommit) {
      parts.push(
        isDetachedEffective
          ? "HEAD detached here"
          : `HEAD on ${attachedHeadBranch ?? "branch"}`
      );
    }
    if (!node.isReachable) parts.push("unreachable commit");
    if (node.isGhost) parts.push("projected preview commit");
    return parts.join(", ");
  };

  return (
    <main
      id="commit-graph-canvas"
      aria-label="Interactive commit graph"
      className="relative flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] drafting-grid min-h-[440px] lg:min-h-0"
    >
      {/* Top Canvas Context & Zoom Bar (floating so wrapped text never shifts the graph) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto max-w-xl rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-2 shadow-xs">
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {activePreview ? (
              <>
                <span className="font-semibold text-[var(--accent-primary)]">
                  Previewing:{" "}
                </span>
                {activePreview.title} — dashed items show projected commit and pointer
                changes.
              </>
            ) : viewSnapshot === "before" && canToggleBeforeAfter ? (
              <>
                <span className="font-semibold text-[var(--branch-amber)]">
                  Viewing Before Snapshot:{" "}
                </span>
                State immediately prior to {lastActionTitle}.
              </>
            ) : (
              scenarioPrompt
            )}
          </p>
        </div>

        <div
          role="toolbar"
          aria-label="Graph zoom controls"
          className="pointer-events-auto flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-xs"
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            aria-label="Zoom out graph"
            title="Zoom out"
            className="inline-flex min-h-7 min-w-7 items-center justify-center rounded px-1.5 text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <ZoomOutIcon className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetViewport}
            title="Fit current graph and reset zoom"
            className="min-h-7 rounded px-2 font-mono text-xs tabular-nums text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
            aria-label="Zoom in graph"
            title="Zoom in"
            className="inline-flex min-h-7 min-w-7 items-center justify-center rounded px-1.5 text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <ZoomInIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Pan/Zoom SVG Stage (full-bleed camera keeps node coordinates stationary across actions) */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative flex flex-1 cursor-grab overflow-hidden active:cursor-grabbing ${
          stageSize
            ? ""
            : "items-center justify-center px-3 pt-36 pb-2 sm:pt-16"
        }`}
      >
        <svg
          width={stageSize ? "100%" : layout.width}
          height={stageSize ? "100%" : layout.height}
          viewBox={stageSize ? undefined : `0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label="Git repository commit directed acyclic graph"
          className={
            stageSize
              ? "block h-full w-full select-none overflow-visible"
              : "max-w-full h-auto select-none overflow-visible"
          }
        >
          <defs>
            <marker
              id="replay-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path
                d="M 1 1.5 L 8.5 5 L 1 8.5 z"
                fill="var(--text-muted)"
              />
            </marker>
          </defs>

          <g
            className={cameraReady && !isDragging ? "sim-camera-glide" : undefined}
            style={
              stageSize
                ? {
                    transform: `translate(${worldOriginX}px, ${worldOriginY}px) scale(${effectiveScale})`,
                  }
                : undefined
            }
          >

            {/* Edges */}
            <g aria-hidden="true">
              {layout.edges.map((edge) => {
                const color = SLOT_COLOR_VAR[edge.colorSlot];
                const isNewEdge =
                  edge.kind === "ghost" ||
                  edge.id.startsWith("ghost-replay:") ||
                  recentEdgeSet.has(edge.id);
                if (edge.kind === "replay") {
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      fill="none"
                      stroke="var(--text-muted)"
                      strokeWidth={1.75}
                      strokeDasharray="5 4"
                      markerEnd="url(#replay-arrow)"
                      opacity={0.8}
                      className={`sim-edge-path ${isNewEdge ? "sim-edge-enter" : ""}`}
                    />
                  );
                }
                if (edge.kind === "ghost") {
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      fill="none"
                      stroke={color}
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                      opacity={0.85}
                      className="sim-edge-path sim-edge-enter"
                    />
                  );
                }
                return (
                  <path
                    key={edge.id}
                    d={edge.d}
                    fill="none"
                    stroke={color}
                    strokeWidth={edge.kind === "merge-secondary" ? 2.25 : 2.75}
                    strokeDasharray={edge.kind === "merge-secondary" ? "6 3" : undefined}
                    opacity={edge.kind === "merge-secondary" ? 0.85 : 0.92}
                    className={`sim-edge-path ${isNewEdge ? "sim-edge-enter" : ""}`}
                  />
                );
              })}
            </g>

            {/* Commit Nodes */}
            {(() => {
              let ghostOrder = 0;
              let resetOrder = 0;
              return layout.nodes.map((node) => {
                const color = SLOT_COLOR_VAR[node.colorSlot];
                const softFill = SLOT_SOFT_VAR[node.colorSlot];
                const isSelected = selectedCommitId === node.commit.id;
                const isDimmed = !node.isReachable || node.isFadedPreview;
                const showDetachedHeadHere =
                  node.isHeadCommit && isDetachedEffective;
                const isJustCreated =
                  !node.isGhost && recentCreatedSet.has(node.commit.id);
                const isResetPulse = !node.isGhost && resetPulseToken > 0;
                const ghostDelayMs = node.isGhost
                  ? Math.min(220, ghostOrder++ * 55)
                  : 0;
                const resetDelayMs = isResetPulse
                  ? Math.min(180, resetOrder++ * 40)
                  : 0;

                return (
                  <g
                    key={
                      node.isGhost
                        ? `ghost-${node.commit.id}`
                        : node.commit.id
                    }
                    data-commit-node="true"
                    transform={`translate(${node.x}, ${node.y})`}
                    opacity={isDimmed ? 0.45 : node.isGhost ? 0.88 : 1}
                    className={`sim-node-group ${
                      !node.isGhost ? "cursor-pointer" : ""
                    }`}
                    role={!node.isGhost ? "button" : undefined}
                    tabIndex={!node.isGhost ? 0 : undefined}
                    aria-label={renderNodeAriaLabel(node)}
                    aria-pressed={!node.isGhost ? isSelected : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!node.isGhost) {
                        onSelectCommit(isSelected ? null : node.commit.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (node.isGhost) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectCommit(isSelected ? null : node.commit.id);
                      }
                    }}
                  >
                    {/* Confirmation halo ripple on commit/merge/rebase or scenario reset */}
                    {isJustCreated && recentTransition && (
                      <circle
                        key={`pulse-${recentTransition.id}-${node.commit.id}`}
                        r={NODE_RADIUS}
                        fill="none"
                        stroke={color}
                        strokeWidth={2.5}
                        className="sim-pulse-ring"
                      />
                    )}
                    {isResetPulse && !isJustCreated && (
                      <circle
                        key={`reset-pulse-${resetPulseToken}-${node.commit.id}`}
                        r={NODE_RADIUS}
                        fill="none"
                        stroke={color}
                        strokeWidth={2}
                        className="sim-pulse-ring"
                        style={
                          resetDelayMs > 0
                            ? { animationDelay: `${resetDelayMs}ms` }
                            : undefined
                        }
                      />
                    )}

                    <g
                      key={
                        isResetPulse && !isJustCreated
                          ? `reset-disc-${resetPulseToken}-${node.commit.id}`
                          : undefined
                      }
                      className={
                        node.isGhost
                          ? "sim-ghost-enter"
                          : isJustCreated || isResetPulse
                            ? "sim-commit-applied"
                            : undefined
                      }
                      style={
                        node.isGhost && ghostDelayMs > 0
                          ? { animationDelay: `${ghostDelayMs}ms` }
                          : isResetPulse && !isJustCreated && resetDelayMs > 0
                            ? { animationDelay: `${resetDelayMs}ms` }
                            : undefined
                      }
                    >
                      {/* Selection Halo */}
                      {isSelected && (
                        <circle
                          r={NODE_RADIUS + 6}
                          fill="none"
                          stroke="var(--focus-ring)"
                          strokeWidth={2}
                          strokeDasharray="3 2"
                        />
                      )}

                      {/* Detached HEAD Amber Outer Ring */}
                      {showDetachedHeadHere && (
                        <circle
                          r={NODE_RADIUS + 5}
                          fill="none"
                          stroke="var(--branch-amber)"
                          strokeWidth={2.25}
                          strokeDasharray="4 3"
                        />
                      )}

                      {/* Main Commit Disc */}
                      <circle
                        r={NODE_RADIUS}
                        fill={node.isGhost ? "var(--bg-surface)" : softFill}
                        stroke={color}
                        strokeWidth={node.isGhost ? 2.25 : 2.75}
                        strokeDasharray={
                          node.isGhost || !node.isReachable ? "5 3" : undefined
                        }
                      />

                      {/* Dual inner ring for 2-parent merge commits */}
                      {node.commit.isMergeCommit && (
                        <circle
                          r={NODE_RADIUS - 5}
                          fill="none"
                          stroke={color}
                          strokeWidth={1.5}
                        />
                      )}

                      {/* Commit Label (C1, C2, C3'...) */}
                      <text
                        y={1}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill="var(--text-primary)"
                        fontSize={12}
                        fontWeight={700}
                        className="font-mono"
                      >
                        {node.commit.label}
                      </text>
                    </g>

                    {/* Short SHA & Truncated Message below commit */}
                    <text
                      y={NODE_RADIUS + 16}
                      textAnchor="middle"
                      fill="var(--text-muted)"
                      fontSize={10.5}
                      className="font-mono tabular-nums"
                    >
                      {node.commit.shortSha}
                    </text>
                    <text
                      y={NODE_RADIUS + 31}
                      textAnchor="middle"
                      fill="var(--text-secondary)"
                      fontSize={11}
                      fontWeight={500}
                    >
                      {node.commit.message.length > 22
                        ? `${node.commit.message.slice(0, 21)}…`
                        : node.commit.message}
                    </text>

                    {/* Unanchored Detached Warning Pill */}
                    {!node.isBranchAnchored && node.isReachable && !node.isGhost && (
                      <g transform={`translate(0, ${NODE_RADIUS + 46})`}>
                        <rect
                          x={-48}
                          y={-9}
                          width={96}
                          height={18}
                          rx={4}
                          fill="var(--branch-amber-soft)"
                          stroke="var(--branch-amber)"
                          strokeWidth={1}
                        />
                        <text
                          y={0.5}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="var(--text-primary)"
                          fontSize={9.5}
                          fontWeight={600}
                        >
                          unbranched
                        </text>
                      </g>
                    )}
                  </g>
                );
              });
            })()}

            {/* Static SSR Branch & HEAD Pointer Fallback (until ResizeObserver mounts HTML overlay) */}
            {!stageSize && (
              <g aria-hidden="true">
                {branchBadges.map((badge) => {
                  const pillWidth = Math.max(
                    badge.isDetachedHead ? 108 : 58,
                    badge.label.length * 7.2 + 18
                  );
                  const badgeHeight = 22;
                  const bColor = SLOT_COLOR_VAR[badge.colorSlot];
                  const bSoft = SLOT_SOFT_VAR[badge.colorSlot];

                  return (
                    <g
                      key={badge.key}
                      transform={`translate(${badge.x}, ${badge.y})`}
                    >
                      {badge.stemLength > 0 && (
                        <line
                          x1={0}
                          y1={badgeHeight / 2}
                          x2={0}
                          y2={badgeHeight / 2 + badge.stemLength}
                          stroke={bColor}
                          strokeWidth={1.5}
                        />
                      )}
                      <rect
                        x={-pillWidth / 2}
                        y={-badgeHeight / 2}
                        width={pillWidth}
                        height={badgeHeight}
                        rx={6}
                        fill={badge.isActive ? bColor : bSoft}
                        stroke={bColor}
                        strokeWidth={1.5}
                      />
                      <text
                        y={0.5}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={
                          badge.isActive
                            ? "var(--bg-surface)"
                            : "var(--text-primary)"
                        }
                        fontSize={11}
                        fontWeight={badge.isDetachedHead ? 700 : 600}
                        className="font-mono"
                      >
                        {badge.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            )}
          </g>
        </svg>

        {/* GPU-composited Branch & HEAD Pointer Overlay (reliably glides even when SVG node count is unchanged) */}
        {stageSize && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div
              className={`absolute left-0 top-0 ${
                cameraReady && !isDragging ? "sim-camera-glide" : ""
              }`}
              style={{
                transform: `translate(${worldOriginX}px, ${worldOriginY}px) scale(${effectiveScale})`,
                transformOrigin: "0 0",
              }}
            >
              {branchBadges.map((badge) => {
                const bColor = SLOT_COLOR_VAR[badge.colorSlot];
                const bSoft = SLOT_SOFT_VAR[badge.colorSlot];

                return (
                  <div
                    key={badge.key}
                    data-ref-pill={badge.key}
                    className="sim-ref-pill absolute left-0 top-0 flex flex-col items-center"
                    style={{
                      transform: `translate3d(${badge.x}px, ${badge.y}px, 0) translate(-50%, -11px)`,
                    }}
                  >
                    <span
                      className="inline-flex h-[22px] items-center justify-center whitespace-nowrap rounded-[6px] border-[1.5px] px-2.5 font-mono text-[11px] leading-none"
                      style={{
                        backgroundColor: badge.isActive ? bColor : bSoft,
                        borderColor: bColor,
                        color: badge.isActive
                          ? "var(--bg-surface)"
                          : "var(--text-primary)",
                        fontWeight: badge.isDetachedHead ? 700 : 600,
                      }}
                    >
                      {badge.label}
                    </span>
                    {badge.stemLength > 0 && (
                      <span
                        className="block w-[1.5px]"
                        style={{
                          height: `${badge.stemLength}px`,
                          backgroundColor: bColor,
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Before/After Comparison Switch + Legend */}
      <div className="relative z-10 flex min-h-[46px] flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border-2 border-[var(--branch-cobalt)] bg-[var(--branch-cobalt-soft)]" />
            Commit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="relative inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-[var(--branch-vermilion)] bg-[var(--branch-vermilion-soft)]">
              <span className="h-1.5 w-1.5 rounded-full border border-[var(--branch-vermilion)]" />
            </span>
            Merge (2 parents)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border-2 border-dashed border-[var(--branch-amber)]" />
            Detached HEAD
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border-2 border-dashed border-[var(--text-muted)] opacity-60" />
            Superseded / Ghost
          </span>
        </div>

        {canToggleBeforeAfter && (
          <div
            role="group"
            aria-label="Compare before and after operation"
            className="inline-flex items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewSnapshot === "before"}
              onClick={() => onChangeViewSnapshot("before")}
              className="rounded px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] sim-transition aria-pressed:bg-[var(--bg-surface)] aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-xs"
            >
              Before
            </button>
            <button
              type="button"
              aria-pressed={viewSnapshot === "after"}
              onClick={() => onChangeViewSnapshot("after")}
              className="rounded px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] sim-transition aria-pressed:bg-[var(--bg-surface)] aria-pressed:text-[var(--text-primary)] aria-pressed:shadow-xs"
            >
              After
            </button>
          </div>
        )}
      </div>
    </main>
  );
});
