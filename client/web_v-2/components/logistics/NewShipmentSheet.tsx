"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createShipment } from "@/lib/api/shipments";
import { useT } from "@/lib/i18n";
import type { CommodityType, RoutePriority } from "@/lib/types/api";
import { ApiErrorState, COMMODITIES, inNer, NER_BOUNDS, PlacePicker, PRIORITIES, useNotify, type Picked } from "./shared";

type Errors = Partial<Record<"commodity" | "quantity" | "origin" | "dest", string>>;
const NONE = "none";

export function NewShipmentSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: () => void;
}) {
  const t = useT("logistics");
  const c = useT("common");
  const notify = useNotify();
  const [commodity, setCommodity] = useState<string>("");
  const [priority, setPriority] = useState<string>(NONE);
  const [quantity, setQuantity] = useState("");
  const [origin, setOrigin] = useState<Picked | null>(null);
  const [dest, setDest] = useState<Picked | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<unknown>(null);

  function reset() {
    setCommodity("");
    setPriority(NONE);
    setQuantity("");
    setOrigin(null);
    setDest(null);
    setErrors({});
    setApiError(null);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!commodity) e.commodity = t("form.commodityRequired");
    if (quantity.trim() !== "") {
      const q = Number(quantity);
      if (!Number.isFinite(q) || q <= 0) e.quantity = t("form.quantityInvalid");
    }
    if (!origin) e.origin = t("form.originRequired");
    else if (!inNer(origin.lat, origin.lng)) e.origin = t("form.outsideNer");
    if (!dest) e.dest = t("form.destRequired");
    else if (!inNer(dest.lat, dest.lng)) e.dest = t("form.outsideNer");
    else if (origin && origin.lat === dest.lat && origin.lng === dest.lng) e.dest = t("form.sameAsOrigin");
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setApiError(null);
    if (Object.keys(e).length > 0 || !origin || !dest) return;
    setSubmitting(true);
    try {
      const s = await createShipment({
        commodity_type: commodity as CommodityType,
        priority: priority === NONE ? undefined : (priority as RoutePriority),
        quantity: quantity.trim() === "" ? undefined : Number(quantity),
        origin: { lat: origin.lat, lng: origin.lng },
        dest: { lat: dest.lat, lng: dest.lng },
      });
      notify("success", t("form.created", { id: s.shipment_id }));
      reset();
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setApiError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={c("actions.close")}>
        <SheetHeader>
          <SheetTitle>{t("shipments.new")}</SheetTitle>
          <SheetDescription>{t("form.description")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
          <Field label={t("form.commodity")} required requiredIndicator="*" error={errors.commodity}>
            <Select value={commodity} onValueChange={setCommodity}>
              <SelectTrigger><SelectValue placeholder={t("form.choose")} /></SelectTrigger>
              <SelectContent>
                {COMMODITIES.map((s) => <SelectItem key={s} value={s}>{t(`commodity.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("form.priority")} hint={t("form.priorityHint")}>
            <Select value={priority} onValueChange={setPriority}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("common.notSet")}</SelectItem>
                {PRIORITIES.map((s) => <SelectItem key={s} value={s}>{t(`priority.${s}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("form.quantity")} hint={t("form.quantityHint")} error={errors.quantity}>
            <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
          <PlacePicker
            label={t("form.origin")}
            required
            value={origin}
            onChange={setOrigin}
            error={errors.origin}
            hint={t("form.nerHint", { minLat: NER_BOUNDS.minLat, maxLat: NER_BOUNDS.maxLat, minLng: NER_BOUNDS.minLng, maxLng: NER_BOUNDS.maxLng })}
          />
          <PlacePicker label={t("form.dest")} required value={dest} onChange={setDest} error={errors.dest} />
          {apiError ? <ApiErrorState error={apiError} className="py-2" titleKey="form.failed" /> : null}
          <SheetFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("actions.cancel")}</Button>
            <Button type="submit" loading={submitting}>{t("form.submit")}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
