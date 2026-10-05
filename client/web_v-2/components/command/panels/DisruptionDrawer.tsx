"use client";

import Link from "next/link";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useT } from "@/lib/i18n";
import { DisruptionDetailView } from "./DisruptionDetailView";

export interface DisruptionDrawerProps {
  disruptionId: string | null;
  onClose: () => void;
  /** Fired after a status change / new evidence so the host can refetch markers and segments. */
  onChanged?: () => void;
}

export function DisruptionDrawer({ disruptionId, onClose, onChanged }: DisruptionDrawerProps) {
  const t = useT("command");
  const tc = useT("common");
  return (
    <Sheet modal={false} open={disruptionId != null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent closeLabel={tc("actions.close")} className="max-w-lg">
        <SheetHeader>
          <SheetTitle>{t("drawer.title")}</SheetTitle>
          <SheetDescription>{t("drawer.description")}</SheetDescription>
          {disruptionId != null ? (
            <Link
              href={`/disruptions/${disruptionId}`}
              className="inline-flex min-h-8 items-center self-start text-sm font-medium text-ink underline decoration-brand decoration-2 underline-offset-4 outline-none hover:decoration-gold focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11"
            >
              {t("drawer.openFull")}
            </Link>
          ) : null}
        </SheetHeader>
        {disruptionId != null ? <DisruptionDetailView key={disruptionId} id={disruptionId} onChanged={onChanged} /> : null}
      </SheetContent>
    </Sheet>
  );
}
