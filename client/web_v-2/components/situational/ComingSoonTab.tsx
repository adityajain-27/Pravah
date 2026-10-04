"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { Clock01Icon } from "@hugeicons/core-free-icons";
import { ApiError } from "@/lib/api/http";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useT } from "@/lib/i18n";
import { errorKind } from "./errorKind";
import { useLoad } from "./useLoad";

/**
 * Calls the endpoint ONCE on first mount. 501 = honest "coming soon".
 * Any other error = ErrorState with manual retry. A 2xx payload has no known
 * shape yet, so it is not rendered as numbers (we would only be guessing).
 */
export function ComingSoonTab({ kind, load }: { kind: "connectivity" | "accessibility"; load: () => Promise<unknown> }) {
  const t = useT("situational");
  const tc = useT("common");
  const { data, error, loading, reload } = useLoad(load, []);

  if (loading && !error && data === null) return <Skeleton className="h-48 w-full" />;

  if (error) {
    if (error instanceof ApiError && error.status === 501) {
      return (
        <EmptyState
          icon={<HugeiconsIcon icon={Clock01Icon} size={28} />}
          title={t("soon.title")}
          body={t(`soon.${kind}`)}
        />
      );
    }
    const k = errorKind(error);
    return (
      <ErrorState
        kind={k}
        title={tc(`states.error.${k}.title`)}
        body={tc(`states.error.${k}.body`)}
        onRetry={reload}
        retryLabel={tc("actions.retry")}
      />
    );
  }

  return <EmptyState title={t("soon.unshapedTitle")} body={t("soon.unshapedBody")} />;
}
