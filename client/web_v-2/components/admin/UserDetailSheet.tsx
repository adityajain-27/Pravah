"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfidenceThread } from "@/components/ui/confidence-thread";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleBadge } from "@/components/shell/RoleBadge";
import { fetchUserReliability } from "@/lib/api/ops";
import type { AdminUser } from "@/lib/api/admin";
import { useFormat, useT } from "@/lib/i18n";
import type { Role } from "@/lib/roles";
import type { UserReliability } from "@/lib/types/api";
import { AdminError } from "./shared";

export const ALL_ROLES: Role[] = ["admin", "state_officer", "district_officer", "pwd_engineer", "logistician", "driver", "citizen"];

export function ReliabilityBlock({ userId }: { userId: string }) {
  const t = useT("admin");
  const f = useFormat();
  const [state, setState] = useState<{ id: string; data: UserReliability | null; error: unknown } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    fetchUserReliability(userId).then(
      (data) => live && setState({ id: userId, data, error: null }),
      (error: unknown) => live && setState({ id: userId, data: null, error }),
    );
    return () => {
      live = false;
    };
  }, [userId, tick]);

  const cur = state && state.id === userId ? state : null;
  if (!cur) return <Skeleton className="h-24 w-full" aria-label={t("detail.reliabilityLoading")} />;
  if (cur.error || !cur.data) {
    return <AdminError error={cur.error} title={t("detail.reliabilityFailed")} onRetry={() => { setState(null); setTick((n) => n + 1); }} className="py-2" />;
  }
  const r = cur.data;
  const total = r.reports_confirmed + r.reports_rejected;
  const share = (n: number) => (total ? n / total : 0);
  return (
    <div className="flex flex-col gap-3">
      <ConfidenceThread
        value={r.reliability}
        label={t("detail.reliabilityLabel")}
        locale={undefined}
        factors={[
          { key: "confirmed", label: t("detail.confirmedFactor"), weight: share(r.reports_confirmed), contribution: share(r.reports_confirmed), note: t("detail.share", { count: f.number(r.reports_confirmed), total: f.number(total) }) },
          { key: "rejected", label: t("detail.rejectedFactor"), weight: share(r.reports_rejected), contribution: share(r.reports_rejected), note: t("detail.share", { count: f.number(r.reports_rejected), total: f.number(total) }) },
        ]}
      />
      <p className="break-words text-xs text-ink-3">{total === 0 ? t("detail.noReviewed") : t("detail.explain")}</p>
    </div>
  );
}

export function UserDetailSheet({
  user,
  canManage,
  selfId,
  onClose,
  onChangeRole,
}: {
  user: AdminUser | null;
  canManage: boolean;
  selfId: string | null;
  onClose: () => void;
  onChangeRole: (u: AdminUser, role: Role) => Promise<void>;
}) {
  const t = useT("admin");
  const c = useT("common");
  const f = useFormat();
  const [newRole, setNewRole] = useState<Role | "">("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // Reset the draft selection whenever a different user is opened.
  const [forId, setForId] = useState<string | null>(null);
  if ((user?.user_id ?? null) !== forId) {
    setForId(user?.user_id ?? null);
    setNewRole("");
    setConfirming(false);
  }

  const none = t("detail.none");
  const isSelf = !!user && user.user_id === selfId;
  const canSubmit = canManage && !!user && !!newRole && newRole !== user.role;

  async function confirm() {
    if (!user || !newRole) return;
    setBusy(true);
    setConfirming(false);
    const target = newRole;
    setNewRole("");
    await onChangeRole(user, target);
    setBusy(false);
  }

  return (
    <>
      <Sheet open={!!user} onOpenChange={(o) => !o && onClose()}>
        <SheetContent closeLabel={c("actions.close")}>
          {user ? (
            <>
              <SheetHeader>
                <SheetTitle className="break-words">{user.name}</SheetTitle>
                <SheetDescription>{t("detail.description")}</SheetDescription>
              </SheetHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-ink-2">{t("detail.role")}</dt>
                <dd><RoleBadge role={user.role} /></dd>
                <dt className="text-ink-2">{t("detail.phone")}</dt>
                <dd className="break-words text-ink">{user.phone ?? none}</dd>
                <dt className="text-ink-2">{t("detail.email")}</dt>
                <dd className="break-all text-ink">{user.email ?? none}</dd>
                <dt className="text-ink-2">{t("staff.columns.district")}</dt>
                <dd className="text-ink">{user.district_id != null ? t("staff.district", { id: user.district_id }) : t("staff.noDistrict")}</dd>
                <dt className="text-ink-2">{t("detail.language")}</dt>
                <dd className="text-ink">{c(`languages.${user.preferred_language}`)}</dd>
                <dt className="text-ink-2">{t("staff.columns.verified")}</dt>
                <dd className="text-ink">{user.is_verified ? t("staff.verified") : t("staff.unverified")}</dd>
                <dt className="text-ink-2">{t("detail.lastSeen")}</dt>
                <dd className="text-ink">{user.last_seen_at ? f.date(user.last_seen_at, { dateStyle: "medium", timeStyle: "short" }) : t("detail.never")}</dd>
                <dt className="text-ink-2">{t("detail.joined")}</dt>
                <dd className="text-ink">{f.date(user.created_at)}</dd>
              </dl>

              <section aria-labelledby="rel-h" className="flex flex-col gap-2">
                <h3 id="rel-h" className="font-display text-sm font-semibold text-ink">{t("detail.reliabilityTitle")}</h3>
                <ReliabilityBlock userId={user.user_id} />
              </section>

              <section aria-labelledby="role-h" className="flex flex-col gap-3">
                <h3 id="role-h" className="font-display text-sm font-semibold text-ink">{t("detail.changeRole")}</h3>
                <Field
                  label={t("detail.newRole")}
                  disabled={!canManage || busy}
                  hint={!canManage ? t("detail.roleLocked") : newRole === user.role ? t("detail.roleSame") : undefined}
                >
                  <Select value={newRole} onValueChange={(v) => setNewRole(v as Role)} disabled={!canManage || busy}>
                    <SelectTrigger><SelectValue placeholder={c(`roles.${user.role}`)} /></SelectTrigger>
                    <SelectContent>
                      {ALL_ROLES.map((r) => <SelectItem key={r} value={r}>{c(`roles.${r}`)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <div>
                  <Button disabled={!canSubmit} loading={busy} onClick={() => setConfirming(true)}>{t("detail.changeRole")}</Button>
                </div>
              </section>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={confirming && !!user && !!newRole} onOpenChange={setConfirming}>
        <DialogContent closeLabel={c("actions.close")}>
          {user && newRole ? (
            <>
              <DialogHeader>
                <DialogTitle className="break-words">{t("roleDialog.title", { name: user.name })}</DialogTitle>
                <DialogDescription>
                  {t("roleDialog.body", { name: user.name, from: c(`roles.${user.role}`), to: c(`roles.${newRole}`) })}
                </DialogDescription>
              </DialogHeader>
              {isSelf ? <p role="note" className="rounded-control border border-warn/40 bg-sunken p-3 text-sm text-ink">{t("detail.selfWarn")}</p> : null}
              <DialogFooter>
                <Button variant="secondary" onClick={() => setConfirming(false)}>{c("actions.cancel")}</Button>
                <Button variant={isSelf ? "danger" : "primary"} onClick={() => void confirm()}>{t("roleDialog.confirm")}</Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
