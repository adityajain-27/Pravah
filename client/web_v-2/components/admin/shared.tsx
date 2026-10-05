"use client";

import { useCallback } from "react";
import { toast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { ApiError } from "@/lib/api/http";
import { ErrorState } from "@/components/ui/error-state";
import { errorKind } from "@/components/logistics/shared";

export function useNotify() {
  const t = useT("admin");
  return useCallback(
    (tone: "success" | "danger" | "warn" | "info", title: string, description?: string) =>
      toast({ tone, title, description, toneLabel: t(`tone.${tone}`) }),
    [t],
  );
}

/** ErrorState with an optional caller-supplied (already translated) title. */
export function AdminError({ error, onRetry, title, className }: { error: unknown; onRetry?: () => void; title?: string; className?: string }) {
  const c = useT("common");
  const kind = errorKind(error);
  const detail = error instanceof ApiError && kind === "generic" ? error.message : null;
  return (
    <ErrorState
      kind={kind}
      className={className}
      title={title && kind === "generic" ? title : c(`states.error.${kind}.title`)}
      body={
        <>
          {c(`states.error.${kind}.body`)}
          {detail ? <span className="mt-1 block text-ink-3">{detail}</span> : null}
        </>
      }
      onRetry={onRetry}
      retryLabel={c("actions.retry")}
    />
  );
}
