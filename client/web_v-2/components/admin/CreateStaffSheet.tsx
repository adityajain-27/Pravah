"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createStaff } from "@/lib/api/staff";
import { useT } from "@/lib/i18n";
import { STAFF_CREATABLE_ROLES } from "@/lib/roles";
import { AdminError, useNotify } from "./shared";

type Key = "name" | "phone" | "email" | "contact" | "password" | "role" | "district";
const ROLES = STAFF_CREATABLE_ROLES;
const PHONE = /^[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CreateStaffSheet({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => void }) {
  const t = useT("admin");
  const c = useT("common");
  const notify = useNotify();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("");
  const [district, setDistrict] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<unknown>(null);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e: Partial<Record<Key, string>> = {};
    const n = name.trim();
    const p = phone.trim();
    const m = email.trim();
    if (n.length < 2 || n.length > 120) e.name = t("create.errors.name");
    if (p && !PHONE.test(p)) e.phone = t("create.errors.phone");
    if (m && !EMAIL.test(m)) e.email = t("create.errors.email");
    if (!p && !m) e.contact = t("create.errors.contact");
    if (password.length < 8 || password.length > 128) e.password = t("create.errors.password");
    if (!(ROLES as readonly string[]).includes(role)) e.role = t("create.errors.role");
    const d = district.trim();
    if (d && !(/^\d+$/.test(d) && Number(d) > 0)) e.district = t("create.errors.district");
    setErrors(e);
    setApiError(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await createStaff({
        name: n,
        phone: p || undefined,
        email: m || undefined,
        password,
        role: role as (typeof ROLES)[number],
        district_id: d ? Number(d) : undefined,
      });
      notify("success", t("create.created", { name: n, role: c(`roles.${role}`) }));
      setName(""); setPhone(""); setEmail(""); setPassword(""); setRole(""); setDistrict("");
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
          <SheetTitle>{t("create.title")}</SheetTitle>
          <SheetDescription>{t("create.description")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
          <Field label={t("create.name")} required requiredIndicator="*" error={errors.name}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </Field>
          <Field label={t("create.phone")} hint={t("create.phoneHint")} error={errors.phone ?? errors.contact}>
            <Input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
          </Field>
          <Field label={t("create.email")} hint={t("create.contactHint")} error={errors.email}>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          </Field>
          <Field label={t("create.password")} hint={t("create.passwordHint")} required requiredIndicator="*" error={errors.password}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Field label={t("create.role")} required requiredIndicator="*" error={errors.role}>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger><SelectValue placeholder={t("create.role")} /></SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => <SelectItem key={r} value={r}>{c(`roles.${r}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={t("create.district")} hint={t("create.districtHint")} error={errors.district}>
            <Input inputMode="numeric" value={district} onChange={(e) => setDistrict(e.target.value)} />
          </Field>
          {apiError ? <AdminError error={apiError} className="py-2" title={t("create.failed")} /> : null}
          <SheetFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("actions.cancel")}</Button>
            <Button type="submit" loading={busy}>{t("create.submit")}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
