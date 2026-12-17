"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import {
  checkoutBranch,
  checkoutCommit,
  commitChanges,
  createBranch,
  deleteBranch,
  getReachableCommitIds,
  mergeBranch,
  rebaseOnto,
} from "@/lib/git/engine";
import {
  DEFAULT_PRESET,
  SCENARIO_PRESETS,
  getPresetById,
} from "@/lib/git/presets";
import type {
  OperationIntent,
  OperationPreview,
  OperationResult,
  OperationTransition,
  ScenarioPreset,
} from "@/lib/git/types";
import {
  CommitGraphCanvas,
  type CommitGraphCanvasHandle,
} from "./commit-graph-canvas";
import { HeaderBar } from "./header-bar";
import { OperationsPanel } from "./operations-panel";
import { TransitionInspector } from "./transition-inspector";

interface SimulatorStore {
  preset: ScenarioPreset;
  undoStack: OperationTransition[];
  redoStack: OperationTransition[];
}

type SimulatorAction =
  | { type: "load-preset"; presetId: string }
  | { type: "apply-transition"; transition: OperationTransition }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset" };

function createInitialStore(preset: ScenarioPreset): SimulatorStore {
  return {
    preset,
    undoStack: [],
    redoStack: [],
  };
}

function simulatorReducer(
  store: SimulatorStore,
  action: SimulatorAction
): SimulatorStore {
  switch (action.type) {
    case "load-preset": {
      const preset = getPresetById(action.presetId);
      return createInitialStore(preset);
    }
    case "apply-transition":
      return {
        ...store,
        undoStack: [...store.undoStack, action.transition],
        redoStack: [],
      };
    case "undo": {
      if (store.undoStack.length === 0) return store;
      const last = store.undoStack[store.undoStack.length - 1];
      return {
        ...store,
        undoStack: store.undoStack.slice(0, -1),
        redoStack: [...store.redoStack, last],
      };
    }
    case "redo": {
      if (store.redoStack.length === 0) return store;
      const next = store.redoStack[store.redoStack.length - 1];
      return {
        ...store,
        undoStack: [...store.undoStack, next],
        redoStack: store.redoStack.slice(0, -1),
      };
    }
    case "reset":
      return createInitialStore(store.preset);
  }
}

function runIntent(
  repoState: SimulatorStore["preset"]["initialState"],
  intent: OperationIntent
): OperationResult {
  switch (intent.kind) {
    case "commit":
      return commitChanges(repoState, intent.message);
    case "branch-create":
      return createBranch(repoState, intent.name, intent.checkoutNow);
    case "checkout-branch":
      return checkoutBranch(repoState, intent.branchName);
    case "checkout-commit":
      return checkoutCommit(repoState, intent.commitId);
    case "branch-delete":
      return deleteBranch(repoState, intent.branchName);
    case "merge":
      return mergeBranch(repoState, intent.sourceBranch, intent.mode);
    case "rebase":
      return rebaseOnto(repoState, intent.ontoBranch);
  }
}

export function GitSimulatorApp() {
  const canvasRef = useRef<CommitGraphCanvasHandle>(null);
  const [store, dispatch] = useReducer(
    simulatorReducer,
    DEFAULT_PRESET,
    createInitialStore
  );
  const [viewSnapshot, setViewSnapshot] = useState<"after" | "before">("after");
  const [hoverPreview, setHoverPreview] = useState<OperationPreview | null>(null);
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [targetBranchName, setTargetBranchName] = useState<string>("main");
  const [showOrphaned, setShowOrphaned] = useState<boolean>(true);
  const [announcement, setAnnouncement] = useState<string>("");
  const [resetCount, setResetCount] = useState<number>(0);
  const [resetPulseToken, setResetPulseToken] = useState<number>(0);

  const activeTransition =
    store.undoStack.length > 0
      ? store.undoStack[store.undoStack.length - 1]
      : store.preset.initialTransition;

  const canToggleBeforeAfter = store.undoStack.length > 0;

  const displayedState =
    viewSnapshot === "before" && canToggleBeforeAfter
      ? activeTransition.before
      : activeTransition.after;

  const currentRepoState = activeTransition.after;

  const orphanedCount = useMemo(() => {
    const reachable = getReachableCommitIds(currentRepoState);
    return currentRepoState.commitOrder.filter((id) => !reachable.has(id))
      .length;
  }, [currentRepoState]);

  const handleSelectPreset = useCallback((presetId: string) => {
    const preset = getPresetById(presetId);
    dispatch({ type: "load-preset", presetId });
    setViewSnapshot("after");
    setHoverPreview(null);
    setSelectedCommitId(null);
    setResetPulseToken(0);
    canvasRef.current?.resetCamera();
    setAnnouncement(`Loaded scenario: ${preset.name}`);
  }, []);

  const handleUndo = useCallback(() => {
    dispatch({ type: "undo" });
    setViewSnapshot("after");
    setHoverPreview(null);
    setResetPulseToken(0);
    setAnnouncement("Undid last Git operation");
  }, []);

  const handleRedo = useCallback(() => {
    dispatch({ type: "redo" });
    setViewSnapshot("after");
    setHoverPreview(null);
    setResetPulseToken(0);
    setAnnouncement("Redid Git operation");
  }, []);

  const handleReset = useCallback(() => {
    dispatch({ type: "reset" });
    setViewSnapshot("after");
    setHoverPreview(null);
    setSelectedCommitId(null);
    setResetCount((c) => c + 1);
    setResetPulseToken((t) => t + 1);
    canvasRef.current?.resetCamera();
    setAnnouncement(`Reset scenario: ${store.preset.name}`);
  }, [store.preset.name]);

  const handleExecute = useCallback(
    (intent: OperationIntent) => {
      const result = runIntent(currentRepoState, intent);
      if (!result.ok) {
        setAnnouncement(result.error);
        return;
      }
      dispatch({ type: "apply-transition", transition: result.transition });
      setViewSnapshot("after");
      setHoverPreview(null);
      setResetPulseToken(0);
      setAnnouncement(
        `${result.transition.title}. Command: ${result.transition.cliCommand}`
      );
    },
    [currentRepoState]
  );

  // Keyboard shortcuts for Undo / Redo (avoid interfering with text inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo]);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <a
        href="#commit-graph-canvas"
        className="visually-hidden fixed left-3 top-3 z-50 rounded-md bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--accent-primary-ink)] shadow-md"
      >
        Skip to commit graph
      </a>

      <HeaderBar
        presets={SCENARIO_PRESETS}
        activePresetId={store.preset.id}
        onSelectPreset={handleSelectPreset}
        canUndo={store.undoStack.length > 0}
        canRedo={store.redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={handleReset}
        showOrphaned={showOrphaned}
        onToggleOrphaned={() => setShowOrphaned((prev) => !prev)}
        orphanedCount={orphanedCount}
      />

      <div className="flex flex-1 flex-col lg:flex-row lg:overflow-hidden">
        <CommitGraphCanvas
          ref={canvasRef}
          repoState={displayedState}
          baselineState={store.preset.initialState}
          cameraResetKey={`${store.preset.id}-${resetCount}`}
          preview={hoverPreview}
          showOrphaned={showOrphaned}
          selectedCommitId={selectedCommitId}
          onSelectCommit={setSelectedCommitId}
          scenarioPrompt={store.preset.suggestedNext}
          canToggleBeforeAfter={canToggleBeforeAfter}
          viewSnapshot={viewSnapshot}
          onChangeViewSnapshot={setViewSnapshot}
          lastActionTitle={activeTransition.title}
          recentTransition={viewSnapshot === "after" ? activeTransition : null}
          resetPulseToken={resetPulseToken}
        />

        <aside
          aria-label="Git operation controls and explanations"
          className="flex w-full shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:w-[400px] lg:border-l lg:border-t-0 xl:w-[420px] lg:overflow-y-auto"
        >
          <div className="flex-1">
            <OperationsPanel
              repoState={currentRepoState}
              selectedCommitId={selectedCommitId}
              targetBranchName={targetBranchName}
              onChangeTargetBranch={setTargetBranchName}
              onExecute={handleExecute}
              onHoverPreview={setHoverPreview}
            />
          </div>

          <TransitionInspector
            transition={activeTransition}
            preview={hoverPreview}
            canToggleBeforeAfter={canToggleBeforeAfter}
            viewSnapshot={viewSnapshot}
            onChangeViewSnapshot={setViewSnapshot}
            onAnnounce={setAnnouncement}
            resetCount={resetCount}
          />
        </aside>
      </div>

      {/* Single centralized polite status live region outside toolbars */}
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}
