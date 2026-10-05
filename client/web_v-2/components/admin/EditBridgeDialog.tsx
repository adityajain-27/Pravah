"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { num } from "@/lib/format";
import type { Bridge } from "@/lib/types/api";

export type BridgePatch = { bridge_load_rating_t?: number; max_height_m?: number };

function parse(v: string, max: number): { ok: boolean; value?: number } {
  if (v.trim() === "") return { ok: false };
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= max ? { ok: true, value: n } : { ok: false };
}

export function EditBridgeDialog({
  bridge,
  onClose,
  onSave,
}: {
  bridge: Bridge | null;
  onClose: () => void;
  /** Parent applies the change optimistically and rolls back on failure. */
  onSave: (b: Bridge, patch: BridgePatch) => void;
}) {
  const t = useT("admin");
  const c = useT("common");
  return (
    <Dialog open={!!bridge} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={c("actions.close")}>
        {bridge ? <Form key={bridge.segment_id} bridge={bridge} onClose={onClose} onSave={onSave} t={t} cancel={c("actions.cancel")} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Form({ bridge, onClose, onSave, t, cancel }: { bridge: Bridge; onClose: () => void; onSave: (b: Bridge, p: BridgePatch) => void; t: (k: string, v?: Record<string, string | number>) => string; cancel: string }) {
  const r0 = num(bridge.bridge_load_rating_t);
  const h0 = num(bridge.max_height_m);
  const [rating, setRating] = useState(r0 != null ? String(r0) : "");
  const [height, setHeight] = useState(h0 != null ? String(h0) : "");
  const [errors, setErrors] = useState<{ rating?: string; height?: string; form?: string }>({});

  function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e: typeof errors = {};
    const patch: BridgePatch = {};
    const r = parse(rating, 9999.99);
    if (!r.ok) e.rating = t("bridgeEdit.errorRating");
    else if (r.value !== r0) patch.bridge_load_rating_t = r.value;
    // Height may stay blank only if the bridge has none recorded.
    if (height.trim() !== "" || h0 != null) {
      const h = parse(height, 99.99);
      if (!h.ok) e.height = t("bridgeEdit.errorHeight");
      else if (h.value !== h0) patch.max_height_m = h.value;
    }
    if (!e.rating && !e.height && Object.keys(patch).length === 0) e.form = t("bridgeEdit.nothing");
    setErrors(e);
    if (e.rating || e.height || e.form) return;
    onSave(bridge, patch);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{t("bridgeEdit.title")}</DialogTitle>
        <DialogDescription>{t("bridgeEdit.description", { id: bridge.segment_id })}</DialogDescription>
      </DialogHeader>
      <Field label={t("bridgeEdit.rating")} hint={t("bridgeEdit.ratingHint")} error={errors.rating}>
        <Input inputMode="decimal" value={rating} onChange={(e) => setRating(e.target.value)} />
      </Field>
      <Field label={t("bridgeEdit.height")} hint={t("bridgeEdit.heightHint")} error={errors.height}>
        <Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} />
      </Field>
      {errors.form ? <p role="alert" className="text-sm font-medium text-danger">{errors.form}</p> : null}
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>{cancel}</Button>
        <Button type="submit">{t("bridgeEdit.save")}</Button>
      </DialogFooter>
    </form>
  );
}
