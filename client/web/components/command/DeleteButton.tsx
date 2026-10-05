"use client";

import { useState } from "react";
import { IconTrash } from "@/components/command/icons";

interface Props {
  /** What is being deleted, for the aria-label: "vehicle KA-01". */
  what: string;
  /** Shown while confirming — say what else goes with it. */
  warning: string;
  onDelete: () => Promise<unknown>;
}

/**
 * Trash icon -> inline "Delete permanently?" confirm. Two clicks so a stray
 * tap can't wipe a row, without a modal for what is routine test-data cleanup.
 */
export function DeleteButton({ what, warning, onDelete }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete.");
      setBusy(false);
    }
    // On success the row disappears on reload, so there is nothing to reset.
  };

  if (!confirming) {
    return (
      <button
        type="button"
        aria-label={`Delete ${what}`}
        title={`Delete ${what}`}
        onClick={() => setConfirming(true)}
        className="shrink-0 rounded-full p-2 text-neutral-300 hover:bg-red-50 hover:text-red-600"
      >
        <IconTrash className="h-4 w-4" />
      </button>
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5">
      <span className="max-w-[16rem] text-right text-[11px] text-neutral-500">{warning}</span>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={run}
          className="rounded-full bg-red-600 px-3 py-1.5 text-[11.5px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {busy ? "Deleting…" : "Delete"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setConfirming(false); setError(null); }}
          className="rounded-full px-3 py-1.5 text-[11.5px] font-medium text-neutral-500 hover:text-neutral-900"
        >
          Cancel
        </button>
      </div>
      {error && <span className="max-w-[16rem] text-right text-[11px] text-red-600">{error}</span>}
    </div>
  );
}
