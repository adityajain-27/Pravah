"use client";

import { useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useLocale, useT } from "@/lib/i18n";
import { register } from "@/lib/api/auth";
import { startSession } from "@/lib/api/authSession";
import type { AuthUser } from "@/lib/types/auth";
import { errorKey, isEmail, isPhone, normalizeIdentifier } from "./utils";
import { FormAlert, OfflineNote, PasswordInput, focusFirstInvalid, useOnline } from "./shared";

export function RegisterPanel({ onSuccess, onBack }: { onSuccess: (u: AuthUser) => void; onBack: () => void }) {
  const t = useT("auth");
  const { locale } = useLocale();
  const online = useOnline();
  const root = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [errs, setErrs] = useState<{ name?: string; contact?: string; phone?: string; email?: string; pw?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    const p = phone.trim() ? normalizeIdentifier(phone) : "";
    const m = email.trim().toLowerCase();
    const next: typeof errs = {};
    if (name.trim().length < 2) next.name = t("register.nameInvalid");
    if (!p && !m) next.phone = t("register.contactRequired");
    if (p && !isPhone(p)) next.phone = t("register.phoneInvalid");
    if (m && !isEmail(m)) next.email = t("register.emailInvalid");
    if (pw.length < 8 || pw.length > 128) next.pw = t("fields.passwordLength");
    setErrs(next);
    if (Object.keys(next).length) return focusFirstInvalid(root);
    setBusy(true);
    try {
      const res = await register({
        name: name.trim(),
        ...(p ? { phone: p } : {}),
        ...(m ? { email: m } : {}),
        password: pw,
        preferred_language: locale,
      });
      onSuccess(startSession(res));
    } catch (err) {
      setAlert(t(errorKey(err, "register")));
      setBusy(false);
    }
  }

  return (
    <form ref={root} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-ink">{t("register.title")}</h2>
        <p className="mt-1 text-sm text-ink-2">{t("register.citizenNote")}</p>
      </div>
      <FormAlert message={alert} />
      <Field label={t("register.name")} error={errs.name} required>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" size="lg" />
      </Field>
      <Field label={t("register.phone")} hint={t("register.contactHint")} error={errs.phone}>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel-national" inputMode="tel" size="lg" />
      </Field>
      <Field label={t("register.email")} error={errs.email}>
        <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} size="lg" />
      </Field>
      <Field label={t("fields.password")} hint={t("fields.passwordHint")} error={errs.pw} required>
        <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" size="lg" showLabel={t("fields.showPassword")} hideLabel={t("fields.hidePassword")} />
      </Field>
      <OfflineNote />
      <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("register.submitting") : t("register.submit")}</Button>
      <Button type="button" variant="link" onClick={onBack} className="self-start">{t("nav.backToSignIn")}</Button>
    </form>
  );
}
