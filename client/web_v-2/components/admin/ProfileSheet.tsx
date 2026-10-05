"use client";

// Self profile. Exported for the shell's UserMenu to open (the orchestrator wires it in):
//   <ProfileSheet open={open} onOpenChange={setOpen} />

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfidenceThread } from "@/components/ui/confidence-thread";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleBadge } from "@/components/shell/RoleBadge";
import { fetchMe, updateUserProfile } from "@/lib/api/admin";
import { LOCALES, useFormat, useLocale, useT } from "@/lib/i18n";
import type { AuthUser, PreferredLanguage } from "@/lib/types/auth";
import { useAuthStore } from "@/store/authStore";
import { AdminError, useNotify } from "./shared";

export function ProfileSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const c = useT("common");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={c("actions.close")}>
        {/* Mounted only while open, so the draft re-seeds from the store each time. */}
        <ProfileForm onOpenChange={onOpenChange} />
      </SheetContent>
    </Sheet>
  );
}

function ProfileForm({ onOpenChange }: { onOpenChange: (o: boolean) => void }) {
  const t = useT("admin");
  const c = useT("common");
  const f = useFormat();
  const notify = useNotify();
  const { setLocale } = useLocale();
  const user = useAuthStore((s) => s.user);

  const [name, setName] = useState(user?.name ?? "");
  const [lang, setLang] = useState<PreferredLanguage>(user?.preferred_language ?? "en");
  const [nameErr, setNameErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState<unknown>(null);
  const [me, setMe] = useState<AuthUser | null>(null);
  const [meState, setMeState] = useState<"loading" | "idle" | "error">("loading");

  // Reliability comes from /auth/me.
  useEffect(() => {
    let live = true;
    fetchMe().then(
      (r) => {
        if (!live) return;
        setMe(r);
        setMeState("idle");
      },
      () => live && setMeState("error"),
    );
    return () => {
      live = false;
    };
  }, []);

  if (!user) return null;
  const current = user;
  const reliability = me?.reliability ?? current.reliability;
  const confirmed = me?.reports_confirmed ?? current.reports_confirmed;
  const rejected = me?.reports_rejected ?? current.reports_rejected;
  const total = confirmed + rejected;
  const share = (n: number) => (total ? n / total : 0);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const n = name.trim();
    if (n.length < 2 || n.length > 120) {
      setNameErr(t("profile.nameError"));
      return;
    }
    setNameErr(undefined);
    setApiError(null);
    const body: { name?: string; preferred_language?: PreferredLanguage } = {};
    if (n !== current.name) body.name = n;
    if (lang !== current.preferred_language) body.preferred_language = lang;
    if (Object.keys(body).length === 0) {
      notify("info", t("profile.unchanged"));
      return;
    }
    setBusy(true);
    try {
      await updateUserProfile(current.user_id, body);
      useAuthStore.setState((s) => (s.user ? { user: { ...s.user, ...body } } : {}));
      if (body.preferred_language) setLocale(body.preferred_language);
      notify("success", t("profile.saved"));
      onOpenChange(false);
    } catch (e) {
      setApiError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
        <SheetHeader>
          <SheetTitle>{t("profile.title")}</SheetTitle>
          <SheetDescription>{t("profile.description")}</SheetDescription>
        </SheetHeader>
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
          <Field label={t("profile.name")} error={nameErr}>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-2">{t("profile.role")}</dt>
            <dd><RoleBadge role={current.role} /></dd>
            <dt className="text-ink-2">{t("profile.district")}</dt>
            <dd className="text-ink">{current.district_id != null ? t("staff.district", { id: current.district_id }) : t("staff.noDistrict")}</dd>
          </dl>
          <p className="-mt-2 text-xs text-ink-3">{t("profile.districtNote")}</p>
          <Field label={t("profile.language")} hint={t("profile.languageHint")}>
            <Select value={lang} onValueChange={(v) => setLang(v as PreferredLanguage)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {LOCALES.map((l) => <SelectItem key={l} value={l}>{c(`languages.${l}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>

          <section aria-labelledby="profile-rel" className="flex flex-col gap-2">
            <h3 id="profile-rel" className="font-display text-sm font-semibold text-ink">{t("detail.reliabilityTitle")}</h3>
            {meState === "loading" && reliability == null ? (
              <Skeleton className="h-16 w-full" />
            ) : reliability == null ? (
              <p className="text-sm text-ink-2">{t("profile.reliabilityUnavailable")}</p>
            ) : (
              <ConfidenceThread
                value={reliability}
                label={t("profile.reliabilityLabel")}
                factors={[
                  { key: "confirmed", label: t("profile.confirmed"), weight: share(confirmed), contribution: share(confirmed), note: t("detail.share", { count: f.number(confirmed), total: f.number(total) }) },
                  { key: "rejected", label: t("profile.rejected"), weight: share(rejected), contribution: share(rejected), note: t("detail.share", { count: f.number(rejected), total: f.number(total) }) },
                ]}
              />
            )}
            <p className="break-words text-xs text-ink-3">{total === 0 ? t("detail.noReviewed") : t("detail.explain")}</p>
          </section>

          {apiError ? <AdminError error={apiError} title={t("profile.failed")} className="py-2" /> : null}
          <SheetFooter>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>{c("actions.cancel")}</Button>
            <Button type="submit" loading={busy}>{t("profile.save")}</Button>
          </SheetFooter>
        </form>
    </>
  );
}
