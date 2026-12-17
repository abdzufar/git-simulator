"use client";

import { useState } from "react";
import {
  getHeadCommitId,
  previewOperation,
  validateBranchName,
} from "@/lib/git/engine";
import type {
  BranchColorSlot,
  OperationIntent,
  OperationPreview,
  RepoState,
} from "@/lib/git/types";
import {
  CloseIcon,
  FastForwardIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitMergeIcon,
  RebaseIcon,
  WarningIcon,
} from "./icons";

interface OperationsPanelProps {
  repoState: RepoState;
  selectedCommitId: string | null;
  targetBranchName: string;
  onChangeTargetBranch: (branchName: string) => void;
  onExecute: (intent: OperationIntent) => void;
  onHoverPreview: (preview: OperationPreview | null) => void;
}

const SLOT_TEXT_VAR: Record<BranchColorSlot, string> = {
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

export function OperationsPanel({
  repoState,
  selectedCommitId,
  targetBranchName,
  onChangeTargetBranch,
  onExecute,
  onHoverPreview,
}: OperationsPanelProps) {
  const [commitMessage, setCommitMessage] = useState("");
  const [branchNameInput, setBranchNameInput] = useState("");
  const [switchOnCreate, setSwitchOnCreate] = useState(true);
  const [branchError, setBranchError] = useState<string | null>(null);

  const headCommitId = getHeadCommitId(repoState);
  const headCommit = repoState.commits[headCommitId];
  const isDetached = repoState.head.type === "detached";
  const currentBranchName =
    repoState.head.type === "branch" ? repoState.head.branchName : null;

  const otherBranches = repoState.branchOrder.filter(
    (name) => name !== currentBranchName
  );
  const effectiveTargetBranch = otherBranches.includes(targetBranchName)
    ? targetBranchName
    : (otherBranches[0] ?? "");

  const ffPreview = effectiveTargetBranch
    ? previewOperation(repoState, {
        kind: "merge",
        sourceBranch: effectiveTargetBranch,
        mode: "ff",
      })
    : null;

  const threeWayPreview = effectiveTargetBranch
    ? previewOperation(repoState, {
        kind: "merge",
        sourceBranch: effectiveTargetBranch,
        mode: "3way",
      })
    : null;

  const rebasePreview = effectiveTargetBranch
    ? previewOperation(repoState, {
        kind: "rebase",
        ontoBranch: effectiveTargetBranch,
      })
    : null;

  const selectedCommit = selectedCommitId
    ? repoState.commits[selectedCommitId]
    : null;

  const detachPreview = selectedCommit
    ? previewOperation(repoState, {
        kind: "checkout-commit",
        commitId: selectedCommit.id,
      })
    : null;

  const triggerPreview = (intent: OperationIntent) => {
    onHoverPreview(previewOperation(repoState, intent));
  };

  const clearPreview = () => onHoverPreview(null);

  const handleCommitSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onExecute({ kind: "commit", message: commitMessage });
    setCommitMessage("");
    clearPreview();
  };

  const handleBranchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateBranchName(branchNameInput, repoState.branches);
    if (!check.ok) {
      setBranchError(check.error);
      return;
    }
    setBranchError(null);
    onExecute({
      kind: "branch-create",
      name: check.name,
      checkoutNow: switchOnCreate,
    });
    setBranchNameInput("");
    clearPreview();
  };

  const handleRescueDetached = () => {
    let idx = 1;
    let candidate = "rescue-branch";
    while (repoState.branches[candidate]) {
      idx += 1;
      candidate = `rescue-branch-${idx}`;
    }
    onExecute({ kind: "branch-create", name: candidate, checkoutNow: true });
    clearPreview();
  };

  return (
    <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
      {/* 1. HEAD Status & Branch Switcher */}
      <section aria-labelledby="branches-heading" className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="branches-heading"
            className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
          >
            HEAD & Branches
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {headCommit ? `${headCommit.label} · ${headCommit.shortSha}` : ""}
          </span>
        </div>

        {isDetached ? (
          <div className="rounded-lg border border-[var(--branch-amber)] bg-[var(--branch-amber-soft)] p-3 space-y-2">
            <div className="flex items-start gap-2">
              <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--branch-amber)]" />
              <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                <p className="font-semibold">
                  HEAD is detached at{" "}
                  <code className="font-mono">{headCommit?.label}</code>
                </p>
                <p className="mt-0.5 text-[var(--text-secondary)]">
                  New commits advance HEAD directly without updating any branch.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRescueDetached}
              className="w-full min-h-8 rounded-md border border-[var(--branch-amber)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)]"
            >
              Create Branch from Detached HEAD
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
            <span className="text-[var(--text-secondary)]">Checked out:</span>
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              HEAD → {currentBranchName}
            </span>
          </div>
        )}

        {/* Branch Switcher Pills */}
        <ul className="flex flex-wrap gap-1.5" aria-label="Branches">
          {repoState.branchOrder.map((name) => {
            const branch = repoState.branches[name];
            if (!branch) return null;
            const isActive = currentBranchName === name;
            const branchCommit = repoState.commits[branch.targetCommitId];
            const color = SLOT_TEXT_VAR[branch.colorSlot];
            const soft = SLOT_SOFT_VAR[branch.colorSlot];

            return (
              <li key={name} className="inline-flex items-center">
                <div className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] overflow-hidden">
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      if (!isActive) {
                        onExecute({ kind: "checkout-branch", branchName: name });
                        clearPreview();
                      }
                    }}
                    onMouseEnter={() => {
                      if (!isActive)
                        triggerPreview({
                          kind: "checkout-branch",
                          branchName: name,
                        });
                    }}
                    onMouseLeave={clearPreview}
                    onFocus={() => {
                      if (!isActive)
                        triggerPreview({
                          kind: "checkout-branch",
                          branchName: name,
                        });
                    }}
                    onBlur={clearPreview}
                    title={
                      isActive
                        ? `${name} is active at ${branchCommit?.label}`
                        : `Switch HEAD to ${name} (${branchCommit?.label})`
                    }
                    className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)] aria-pressed:font-semibold"
                    style={
                      isActive
                        ? { backgroundColor: soft, color: "var(--text-primary)" }
                        : undefined
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span>{name}</span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {branchCommit?.label}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete branch ${name}`}
                    aria-disabled={isActive}
                    title={
                      isActive
                        ? "Cannot delete the currently checked-out branch"
                        : `Delete branch ${name}`
                    }
                    onClick={() => {
                      if (!isActive) {
                        onExecute({ kind: "branch-delete", branchName: name });
                        clearPreview();
                      }
                    }}
                    className="inline-flex min-h-8 min-w-7 items-center justify-center border-l border-[var(--border-subtle)] text-[var(--text-muted)] sim-transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] aria-disabled:cursor-not-allowed aria-disabled:opacity-35"
                  >
                    <CloseIcon className="h-3 w-3" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Contextual Selected Commit Inspector */}
        {selectedCommit && (
          <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2.5 text-xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                Selected {selectedCommit.label} ({selectedCommit.shortSha})
              </span>
              <button
                type="button"
                aria-disabled={!detachPreview?.valid}
                onMouseEnter={() => {
                  if (detachPreview) onHoverPreview(detachPreview);
                }}
                onMouseLeave={clearPreview}
                onClick={() => {
                  if (detachPreview?.valid) {
                    onExecute({
                      kind: "checkout-commit",
                      commitId: selectedCommit.id,
                    });
                    clearPreview();
                  }
                }}
                className="min-h-7 rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
              >
                Detach HEAD here
              </button>
            </div>
            <p className="text-[var(--text-secondary)]">
              {selectedCommit.message}
              {selectedCommit.parentIds.length > 0 && (
                <span className="ml-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                  ← parents:{" "}
                  {selectedCommit.parentIds
                    .map((pid) => repoState.commits[pid]?.label ?? pid)
                    .join(", ")}
                </span>
              )}
            </p>
          </div>
        )}
      </section>

      {/* 2. Commit & Create Branch */}
      <section aria-labelledby="create-heading" className="p-3.5 space-y-2.5">
        <h2
          id="create-heading"
          className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
        >
          Commit & Branch
        </h2>

        <form onSubmit={handleCommitSubmit} className="flex gap-2">
          <label htmlFor="commit-message-input" className="visually-hidden">
            Commit message
          </label>
          <input
            id="commit-message-input"
            type="text"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message (optional)"
            className="min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="submit"
            onMouseEnter={() =>
              triggerPreview({ kind: "commit", message: commitMessage })
            }
            onMouseLeave={clearPreview}
            onFocus={() =>
              triggerPreview({ kind: "commit", message: commitMessage })
            }
            onBlur={clearPreview}
            className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-ink)] sim-transition hover:opacity-92"
          >
            <GitCommitIcon className="h-3.5 w-3.5" />
            <span>Commit</span>
          </button>
        </form>

        <form onSubmit={handleBranchSubmit} className="space-y-2">
          <div className="flex gap-2">
            <label htmlFor="new-branch-input" className="visually-hidden">
              New branch name
            </label>
            <input
              id="new-branch-input"
              type="text"
              value={branchNameInput}
              onChange={(e) => {
                setBranchNameInput(e.target.value);
                if (branchError) setBranchError(null);
              }}
              aria-invalid={branchError ? "true" : undefined}
              aria-describedby={branchError ? "branch-name-error" : undefined}
              placeholder="New branch (e.g. feat/auth)"
              className="min-h-9 min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:font-sans placeholder:text-sm placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] sim-transition hover:bg-[var(--bg-subtle)]"
            >
              <GitBranchIcon className="h-3.5 w-3.5" />
              <span>Create</span>
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={switchOnCreate}
              onChange={(e) => setSwitchOnCreate(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            <span>
              Switch HEAD to new branch immediately (
              <code className="font-mono">checkout -b</code>)
            </span>
          </label>
          {branchError && (
            <p
              id="branch-name-error"
              role="alert"
              className="text-xs font-medium text-[var(--danger)]"
            >
              {branchError}
            </p>
          )}
        </form>
      </section>

      {/* 3. Merge, Fast-Forward & Rebase */}
      <section aria-labelledby="integrate-heading" className="p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="integrate-heading"
            className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
          >
            Merge & Rebase
          </h2>
          {otherBranches.length > 0 && (
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="target-branch-select"
                className="text-xs text-[var(--text-secondary)]"
              >
                Target
              </label>
              <select
                id="target-branch-select"
                value={effectiveTargetBranch}
                onChange={(e) => onChangeTargetBranch(e.target.value)}
                className="min-h-7 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-xs font-medium text-[var(--text-primary)]"
              >
                {otherBranches.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {otherBranches.length === 0 ? (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            Create a second branch above (or switch to a preset) to practice
            fast-forwarding, 3-way merging, and rebasing.
          </p>
        ) : (
          <div className="space-y-2">
            {/* Fast-Forward Merge */}
            <div className="space-y-1">
              <button
                type="button"
                aria-disabled={!ffPreview?.valid}
                onMouseEnter={() => {
                  if (ffPreview) onHoverPreview(ffPreview);
                }}
                onMouseLeave={clearPreview}
                onFocus={() => {
                  if (ffPreview) onHoverPreview(ffPreview);
                }}
                onBlur={clearPreview}
                onClick={() => {
                  if (ffPreview?.valid) {
                    onExecute({
                      kind: "merge",
                      sourceBranch: effectiveTargetBranch,
                      mode: "ff",
                    });
                    clearPreview();
                  }
                }}
                className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:border-[var(--border-subtle)] aria-disabled:opacity-65"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <FastForwardIcon className="h-4 w-4 text-[var(--branch-cobalt)]" />
                  <span>Fast-Forward Merge</span>
                </span>
                <code className="font-mono text-[11px] text-[var(--text-muted)]">
                  merge {effectiveTargetBranch}
                </code>
              </button>
              {ffPreview && !ffPreview.valid && (
                <p className="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  {ffPreview.disabledReason}
                </p>
              )}
            </div>

            {/* 3-Way Merge / --no-ff */}
            <div className="space-y-1">
              <button
                type="button"
                aria-disabled={!threeWayPreview?.valid}
                onMouseEnter={() => {
                  if (threeWayPreview) onHoverPreview(threeWayPreview);
                }}
                onMouseLeave={clearPreview}
                onFocus={() => {
                  if (threeWayPreview) onHoverPreview(threeWayPreview);
                }}
                onBlur={clearPreview}
                onClick={() => {
                  if (threeWayPreview?.valid) {
                    onExecute({
                      kind: "merge",
                      sourceBranch: effectiveTargetBranch,
                      mode: "3way",
                    });
                    clearPreview();
                  }
                }}
                className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:border-[var(--border-subtle)] aria-disabled:opacity-65"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <GitMergeIcon className="h-4 w-4 text-[var(--branch-teal)]" />
                  <span>
                    {ffPreview?.valid
                      ? "Merge with Commit (--no-ff)"
                      : "3-Way Merge"}
                  </span>
                </span>
                <code className="font-mono text-[11px] text-[var(--text-muted)]">
                  {threeWayPreview?.cliCommand}
                </code>
              </button>
              {threeWayPreview && !threeWayPreview.valid && (
                <p className="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  {threeWayPreview.disabledReason}
                </p>
              )}
            </div>

            {/* Rebase onto target */}
            <div className="space-y-1">
              <button
                type="button"
                aria-disabled={!rebasePreview?.valid}
                onMouseEnter={() => {
                  if (rebasePreview) onHoverPreview(rebasePreview);
                }}
                onMouseLeave={clearPreview}
                onFocus={() => {
                  if (rebasePreview) onHoverPreview(rebasePreview);
                }}
                onBlur={clearPreview}
                onClick={() => {
                  if (rebasePreview?.valid) {
                    onExecute({
                      kind: "rebase",
                      ontoBranch: effectiveTargetBranch,
                    });
                    clearPreview();
                  }
                }}
                className="flex w-full min-h-10 items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs sim-transition hover:bg-[var(--bg-subtle)] aria-disabled:cursor-not-allowed aria-disabled:border-[var(--border-subtle)] aria-disabled:opacity-65"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                  <RebaseIcon className="h-4 w-4 text-[var(--branch-vermilion)]" />
                  <span>Rebase onto {effectiveTargetBranch}</span>
                </span>
                <code className="font-mono text-[11px] text-[var(--text-muted)]">
                  rebase {effectiveTargetBranch}
                </code>
              </button>
              {rebasePreview && !rebasePreview.valid && (
                <p className="px-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  {rebasePreview.disabledReason}
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
