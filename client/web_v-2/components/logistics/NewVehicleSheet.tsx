"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createVehicle } from "@/lib/api/fleet";
import { useT } from "@/lib/i18n";
import type { VehicleType } from "@/lib/types/api";
import { ApiErrorState, useNotify } from "./shared";

export const VEHICLE_TYPES: VehicleType[] = ["truck", "mini_truck", "pickup", "motorcycle", "boat", "other"];
type Key = "reg_no" | "type" | "gvw" | "height" | "width";

function dec(v: string): { ok: boolean; value?: number } {
  if (v.trim() === "") return { ok: true };
  const n = Number(v);
  return n > 0 && n <= 9999.99 ? { ok: true, value: n } : { ok: false };
}

export function NewVehicleSheet({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => void }) {
  const t = useT("logistics");
  const c = useT("common");
  const notify = useNotify();
  const [regNo, setRegNo] = useState("");
  const [type, setType] = useState("");
  const [gvw, setGvw] = useState("");
  const [height, setHeight] = useState("");
  const [width, setWidth] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<unknown>(null);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e: Partial<Record<Key, string>> = {};
    const reg = regNo.trim();
    if (reg.length < 4 || reg.length > 20) e.reg_no = t("vehicleForm.regInvalid");
    if (!type) e.type = t("vehicleForm.typeRequired");
    const g = dec(gvw);
    const h = dec(height);
    const w = dec(width);
    if (!g.ok) e.gvw = t("vehicleForm.numberInvalid");
    if (!h.ok) e.height = t("vehicleForm.numberInvalid");
    if (!w.ok) e.width = t("vehicleForm.numberInvalid");
    setErrors(e);
    setApiError(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const v = await createVehicle({
        reg_no: reg,
        type: type as VehicleType,
        gvw_tonnes: g.value,
        height_m: h.value,
        width_m: w.value,
        device_id: deviceId.trim() || undefined,
      });
      notify("success", t("vehicleForm.created", { reg: v.reg_no }));
      setRegNo("");
      setType("");
      setGvw("");
      setHeight("");
      setWidth("");
      setDeviceId("");
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={c("actions.close")}>
        <SheetHeader>
          <SheetTitle>{t("fleet.new")}</SheetTitle>
          <SheetDescription>{t("vehicleForm.description")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
          <Field label={t("vehicleForm.reg")} required requiredIndicator="*" error={errors.reg_no}>
            <Input value={regNo} onChange={(e) => setRegNo(e.target.value)} autoComplete="off" />
          </Field>
          <Field label={t("vehicleForm.type")} required requiredIndicator="*" error={errors.type}>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue placeholder={t("form.choose")} /></SelectTrigger>
              <SelectContent>
                {VEHICLE_TYPES.map((v) => <SelectItem key={v} value={v}>{t(`vehicleType.${v}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("vehicleForm.gvw")} hint={t("vehicleForm.constraintHint")} error={errors.gvw}>
            <Input inputMode="decimal" value={gvw} onChange={(e) => setGvw(e.target.value)} />
          </Field>
          <Field label={t("vehicleForm.height")} error={errors.height}>
            <Input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} />
          </Field>
          <Field label={t("vehicleForm.width")} error={errors.width}>
            <Input inputMode="decimal" value={width} onChange={(e) => setWidth(e.target.value)} />
          </Field>
          <Field label={t("vehicleForm.device")}>
            <Input value={deviceId} onChange={(e) => setDeviceId(e.target.value)} autoComplete="off" />
          </Field>
          {apiError ? <ApiErrorState error={apiError} className="py-2" titleKey="vehicleForm.failed" /> : null}
          <SheetFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("actions.cancel")}</Button>
            <Button type="submit" loading={busy}>{t("vehicleForm.submit")}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
