"use client";

import { useRef, useState, type FormEvent } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { sendOtp, signInWithOtp, signInWithPassword } from "@/lib/api/authSession";
import type { AuthUser } from "@/lib/types/auth";
import { errorKey, isIdentifier, normalizeIdentifier } from "./utils";
import { OtpCodeField } from "./OtpCodeField";
import { FormAlert, OfflineNote, PasswordInput, RESEND_SECONDS, focusFirstInvalid, useCountdown, useOnline, useStepFocus } from "./shared";

type Props = { onSuccess: (u: AuthUser) => void; onForgot: () => void };

// Demo access for the SIH evaluation. Credentials belong to a dedicated
// test account. Remove this block (and the button below) after the demo.
const DEMO_EMAIL = "adityaalba26@gmail.com";
const DEMO_PASSWORD = "test@1122";

function PasswordForm({ onSuccess, onForgot }: Props) {
  const t = useT("auth");
  const online = useOnline();
  const root = useRef<HTMLFormElement>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [errs, setErrs] = useState<{ identifier?: string; password?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function demoLogin() {
    setAlert(null);
    setBusy(true);
    try {
      onSuccess(await signInWithPassword(normalizeIdentifier(DEMO_EMAIL), DEMO_PASSWORD));
    } catch (err) {
      setAlert(t(errorKey(err, "login")));
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const id = normalizeIdentifier(identifier);
    const next: typeof errs = {};
    if (id.length < 3) next.identifier = t("fields.identifierRequired");
    if (!password) next.password = t("fields.passwordRequired");
    setErrs(next);
    setAlert(null);
    if (next.identifier || next.password) return focusFirstInvalid(root);
    setBusy(true);
    try {
      onSuccess(await signInWithPassword(id, password));
    } catch (err) {
      setAlert(t(errorKey(err, "login")));
      setBusy(false);
    }
  }

  return (
    <form ref={root} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormAlert message={alert} />
      <Field label={t("fields.identifier")} hint={t("fields.identifierHint")} error={errs.identifier} required>
        <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} size="lg" />
      </Field>
      <Field label={t("fields.password")} error={errs.password} required>
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" size="lg" showLabel={t("fields.showPassword")} hideLabel={t("fields.hidePassword")} />
      </Field>
      <OfflineNote />
      <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("password.submitting") : t("password.submit")}</Button>
      <Button type="button" variant="link" onClick={onForgot} className="self-start">{t("password.forgot")}</Button>
      <div className="mt-2 flex flex-col gap-2 border-t border-line pt-4">
        <p className="text-center text-xs text-ink-2">Evaluator access</p>
        <Button type="button" variant="secondary" size="lg" onClick={demoLogin} disabled={busy || !online}>
          Continue as Admin
        </Button>
      </div>
    </form>
  );
}

function OtpForm({ onSuccess }: Pick<Props, "onSuccess">) {
  const t = useT("auth");
  const online = useOnline();
  const [step, setStep] = useState<"request" | "verify">("request");
  const root = useStepFocus(step);
  const [identifier, setIdentifier] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [errs, setErrs] = useState<{ identifier?: string; code?: string }>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [left, startCountdown] = useCountdown();

  async function request(id: string, resend: boolean) {
    setBusy(true);
    setAlert(null);
    setNotice(null);
    try {
      await sendOtp(id);
      setSentTo(id);
      setCode("");
      setErrs({});
      startCountdown(RESEND_SECONDS);
      if (resend) setNotice(t("otp.resent"));
      setStep("verify");
    } catch (err) {
      setAlert(t(errorKey(err, "otpRequest")));
    } finally {
      setBusy(false);
    }
  }

  function submitRequest(e: FormEvent) {
    e.preventDefault();
    const id = normalizeIdentifier(identifier);
    if (!isIdentifier(id)) {
      setErrs({ identifier: t("fields.identifierInvalid") });
      setAlert(null);
      return focusFirstInvalid(root);
    }
    setErrs({});
    void request(id, false);
  }

  async function submitVerify(e: FormEvent) {
    e.preventDefault();
    setAlert(null);
    if (!/^\d{6}$/.test(code)) {
      setErrs({ code: t("otp.codeIncomplete") });
      return focusFirstInvalid(root);
    }
    setErrs({});
    setBusy(true);
    try {
      onSuccess(await signInWithOtp(sentTo, code));
    } catch (err) {
      const key = errorKey(err, "otpVerify");
      if (key === "errors.otpInvalid" || key === "errors.otpExpired") {
        setErrs({ code: t(key) });
        focusFirstInvalid(root);
      } else {
        setAlert(t(key));
      }
      setBusy(false);
    }
  }

  if (step === "request") {
    return (
      <div ref={root}>
        <form onSubmit={submitRequest} noValidate className="flex flex-col gap-4">
          <p className="text-sm text-ink-2">{t("otp.requestIntro")}</p>
          <FormAlert message={alert} />
          <Field label={t("fields.identifier")} hint={t("fields.identifierHint")} error={errs.identifier} required>
            <Input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} size="lg" data-autofocus />
          </Field>
          <OfflineNote />
          <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("otp.sending") : t("otp.send")}</Button>
        </form>
      </div>
    );
  }

  return (
    <div ref={root}>
      <form onSubmit={submitVerify} noValidate className="flex flex-col gap-4">
        <p className="text-sm text-ink-2">{t("otp.sentTo", { identifier: sentTo })}</p>
        <FormAlert message={alert} />
        <OtpCodeField value={code} onChange={setCode} error={errs.code} autoFocus />
        <div role="status" className="min-h-5 text-sm text-ink-2">{notice}</div>
        <OfflineNote />
        <Button type="submit" size="lg" loading={busy} disabled={!online}>{busy ? t("otp.verifying") : t("otp.verify")}</Button>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Button type="button" variant="link" onClick={() => request(sentTo, true)} disabled={left > 0 || busy}>
            {left > 0 ? t("otp.resendIn", { seconds: left }) : t("otp.resend")}
          </Button>
          <Button type="button" variant="link" onClick={() => { setStep("request"); setAlert(null); setErrs({}); setNotice(null); }}>
            {t("otp.changeIdentifier")}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function SignInPanel(props: Props) {
  const t = useT("auth");
  const [tab, setTab] = useState("password");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList aria-label={t("signIn.methodLabel")}>
        <TabsTrigger value="password">{t("signIn.tabPassword")}</TabsTrigger>
        <TabsTrigger value="otp">{t("signIn.tabOtp")}</TabsTrigger>
      </TabsList>
      <TabsContent value="password" className="pt-2"><PasswordForm {...props} /></TabsContent>
      <TabsContent value="otp" className="pt-2"><OtpForm onSuccess={props.onSuccess} /></TabsContent>
    </Tabs>
  );
}