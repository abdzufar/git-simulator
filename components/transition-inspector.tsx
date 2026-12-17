"use client";

import { useState } from "react";
import { getCommitTag } from "@/lib/git/engine";
import type { OperationPreview, OperationTransition } from "@/lib/git/types";
import { CheckIcon, CopyIcon } from "./icons";

interface TransitionInspectorProps {
  transition: OperationTransition;
  preview: OperationPreview | null;
  canToggleBeforeAfter: boolean;
  viewSnapshot: "after" | "before";
  onChangeViewSnapshot: (mode: "after" | "before") => void;
  onAnnounce: (message: string) => void;
  resetCount: number;
}

export function TransitionInspector({
  transition,
  preview,
  canToggleBeforeAfter,
  viewSnapshot,
  onChangeViewSnapshot,
  onAnnounce,
  resetCount,
}: TransitionInspectorProps) {
  const [copied, setCopied] = useState(false);

  const isPreviewMode = Boolean(preview);
  const cliCommand = preview ? preview.cliCommand : transition.cliCommand;
  const headingTitle = preview ? `Preview: ${preview.title}` : transition.title;
  const explanation = preview ? preview.explanation : transition.summary;

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopied(true);
      onAnnounce(`Copied command: ${cliCommand}`);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onAnnounce("Clipboard copy failed");
    }
  };

  return (
    <section
      aria-labelledby="inspector-heading"
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/75 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="inspector-heading"
          className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
        >
          {isPreviewMode ? "Live Preview" : "Before / After Explanation"}
        </h2>

        {!isPreviewMode && canToggleBeforeAfter && (
          <div
            role="group"
            aria-label="Inspect before or after state"
            className="inline-flex items-center rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={viewSnapshot === "before"}
              onClick={() => onChangeViewSnapshot("before")}
              className="rounded px-2 py-0.5 font-medium text-[var(--text-secondary)] sim-transition aria-pressed:bg-[var(--accent-primary)] aria-pressed:text-[var(--accent-primary-ink)]"
            >
              Before
            </button>
            <button
              type="button"
              aria-pressed={viewSnapshot === "after"}
              onClick={() => onChangeViewSnapshot("after")}
              className="rounded px-2 py-0.5 font-medium text-[var(--text-secondary)] sim-transition aria-pressed:bg-[var(--accent-primary)] aria-pressed:text-[var(--accent-primary-ink)]"
            >
              After
            </button>
          </div>
        )}
      </div>

      {/* Equivalent CLI Command Strip */}
      <div className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-xs text-[var(--text-primary)]">
          <span className="select-none text-[var(--text-muted)]">$ </span>
          {cliCommand}
        </code>
        <button
          type="button"
          onClick={handleCopyCli}
          aria-label="Copy equivalent git command"
          title="Copy command"
          className="inline-flex min-h-7 min-w-7 shrink-0 items-center justify-center rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 text-[var(--text-secondary)] sim-transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          {copied ? (
            <CheckIcon className="h-3.5 w-3.5 text-[var(--success)]" />
          ) : (
            <CopyIcon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      <div
        key={isPreviewMode ? `prev-${preview?.title}` : `${transition.id}-${resetCount}`}
        className="space-y-1.5 sim-inspector-enter"
      >
        <p className="text-xs font-semibold text-[var(--text-primary)]">
          {headingTitle}
        </p>
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          {explanation}
        </p>
      </div>

      {/* Concrete Before -> After Ref & Commit Deltas */}
      {!isPreviewMode &&
        (transition.highlights.movedRefs.length > 0 ||
          transition.highlights.replayedPairs.length > 0) && (
          <div className="flex flex-wrap gap-1.5 pt-0.5 text-[11px] font-mono">
            {transition.highlights.movedRefs.map((move) => (
              <span
                key={`${move.ref}-${move.toId}`}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-primary)]"
              >
                <span className="font-semibold">{move.ref}:</span>
                <span>
                  {transition.before.commits[move.fromId]?.label ?? move.fromId} →{" "}
                  {transition.after.commits[move.toId]?.label ?? move.toId}
                </span>
              </span>
            ))}
            {transition.highlights.replayedPairs.map((pair) => (
              <span
                key={`${pair.fromId}-${pair.toId}`}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]"
              >
                <span>
                  {getCommitTag(transition.before, pair.fromId)} ⇢{" "}
                  {getCommitTag(transition.after, pair.toId)}
                </span>
              </span>
            ))}
          </div>
        )}
    </section>
  );
}
