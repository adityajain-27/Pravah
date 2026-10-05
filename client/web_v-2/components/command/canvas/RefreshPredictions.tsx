"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/http";
import { refreshPredictions } from "@/lib/api/network";
import { useT } from "@/lib/i18n";
import type { RiskHorizon } from "@/lib/types/api";

/** Admin / state officer only (caller gates). Triggers the batch ML scoring job. */
export function RefreshPredictions({ horizon, onDone }: { horizon: RiskHorizon; onDone: () => void }) {
  const t = useT("command");
  const tc = useT("common");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const res = await refreshPredictions(horizon);
      setOpen(false);
      toast({
        tone: "success",
        toneLabel: t("canvas.refresh.toneSuccess"),
        title: t("canvas.refresh.success", { count: res.scored }),
      });
      onDone();
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const key = status === 403 ? "forbidden" : status === 429 ? "rateLimited" : "failed";
      setOpen(false);
      toast({
        tone: "danger",
        toneLabel: t("canvas.refresh.toneError"),
        title: t(`canvas.refresh.${key}Title`),
        description: t(`canvas.refresh.${key}Body`),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("canvas.refresh.button")}
      </Button>
      <Dialog open={open} onOpenChange={(o) => (busy ? null : setOpen(o))}>
        <DialogContent closeLabel={tc("actions.close")}>
          <DialogHeader>
            <DialogTitle>{t("canvas.refresh.title")}</DialogTitle>
            <DialogDescription>{t("canvas.refresh.body", { horizon })}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="secondary" disabled={busy} onClick={() => setOpen(false)}>
              {tc("actions.cancel")}
            </Button>
            <Button loading={busy} onClick={run}>
              {t("canvas.refresh.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
