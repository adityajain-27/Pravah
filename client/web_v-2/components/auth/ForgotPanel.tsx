"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { forgotPassword, resetPassword } from "@/lib/api/auth";
import { errorKey, isIdentifier, normalizeIdentifier } from "./utils";
import { OtpCodeField } from "./OtpCodeField";
import { FormAlert, OfflineNote, PasswordInput, RESEND_SECONDS, focusFirstInvalid, useCountdown, useOnline, useStepFocus } from "./shared";

/** Two steps: ask for a code (server: POST /auth/password/forgot), then code + new password (POST /auth/password/reset). */
export function ForgotPanel({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const t = useT("auth");
  const online = useOnline();
  const [step, setStep] = useState<"request" | "reset">("request");
  const root = useStepFocus(step);
  const [identifier, setIdentifier] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [errs, setErrs] = useState<{ identifier?: string; code?: string; pw?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, startCountdown] = useCountdown();

  async function request(id: string) {
    setBusy(true);
    setAlert(null);
    try {
      await forgotPassword(id);
      setSentTo(id);
      setCode("");
      startCountdown(RESEND_SECONDS);
      setStep("reset");
    } catch (err) {
      setAlert(t(errorKey(err, "forgot")));
    } finally {
      setBusy(false);
    }
  }

  function submitRequest(e: FormEvent) {
    e.preventDefault();
    const id = normalizeIdentifier(identifier);
    if (!isIdentifier(id)) {
      setErrs({ identifier: t("fields.identifierInvalid") });
      return focusFirstInvalid(root);
    }
    setErrs({});
    void request(id);
  }

  async function submitReset(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    const next: typeof errs = {};
    if (!/^\d{6}$/.test(code)) next.code = t("otp.codeIncomplete");
    if (pw.length < 8 || pw.length > 128) next.pw = t("fields.passwordLength");
    setErrs(next);
    if (next.code || next.pw) return focusFirstInvalid(root);
    setBusy(true);
    try {
      await resetPassword({ identifier: sentTo, otp: code, new_password: pw });
      onDone();
    } catch (err) {
      const key = errorKey(err, "reset");
      if (key === "errors.otpInvalid" || key === "errors.otpExpired") {
        setErrs({ code: t(key) });
        focusFirstInvalid(root);
      } else {
        setAlert(t(key));
      }
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-ink" tabIndex={-1}>{t("forgot.title")}</h2>
        <p className="mt-1 text-sm text-ink-2">{step === "request" ? t("forgot.requestIntro") : t("forgot.resetIntro", { identifier: sentTo })}</p>
      </div>
      {step === "request" ? (
        <form onSubmit={submitRequest} noValidate className="flex flex-col gap-4">
          <FormAlert message={alert} />
          <Field label={t("fields.identifier")} hint={t("fields.identifierHint")} error={errs.identifier} required>
            <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} size="lg" data-autofocus />
          </Field>
          <OfflineNote />
          <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("otp.sending") : t("forgot.send")}</Button>
        </form>
      ) : (
        <form onSubmit={submitReset} noValidate className="flex flex-col gap-4">
          <FormAlert message={alert} />
          <OtpCodeField value={code} onChange={setCode} error={errs.code} autoFocus />
          <Field label={t("forgot.newPassword")} hint={t("fields.passwordHint")} error={errs.pw} required>
            <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" size="lg" showLabel={t("fields.showPassword")} hideLabel={t("fields.hidePassword")} />
          </Field>
          <OfflineNote />
          <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("forgot.resetting") : t("forgot.reset")}</Button>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Button type="button" variant="link" onClick={() => request(sentTo)} disabled={left > 0 || busy}>
              {left > 0 ? t("otp.resendIn", { seconds: left }) : t("otp.resend")}
            </Button>
            <Button type="button" variant="link" onClick={() => { setStep("request"); setAlert(null); setErrs({}); }}>{t("otp.changeIdentifier")}</Button>
          </div>
        </form>
      )}
      <Button type="button" variant="link" onClick={onBack} className="self-start">{t("nav.backToSignIn")}</Button>
    </div>
  );
}
