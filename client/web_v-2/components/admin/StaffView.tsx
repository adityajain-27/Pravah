"use client";

import { useCallback, useMemo, useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CheckmarkCircle02Icon, UserAdd01Icon, UserGroupIcon, HelpCircleIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/PageHeader";
import { RoleBadge } from "@/components/shell/RoleBadge";
import { Pager, StateChip, useResource } from "@/components/logistics/shared";
import { fetchUsersPage, updateUserRole, type AdminUser } from "@/lib/api/admin";
import { useFormat, useT } from "@/lib/i18n";
import type { Role } from "@/lib/roles";
import { useAuthStore } from "@/store/authStore";
import { CreateStaffSheet } from "./CreateStaffSheet";
import { ALL_ROLES, UserDetailSheet } from "./UserDetailSheet";
import { AdminError, useNotify } from "./shared";

const PAGE_SIZE = 20;
const ALL = "all";

export function StaffView() {
  const t = useT("admin");
  const c = useT("common");
  const f = useFormat();
  const notify = useNotify();
  const me = useAuthStore((s) => s.user);
  const isAdmin = me?.role === "admin";

  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const fetcher = useCallback(() => fetchUsersPage(page, PAGE_SIZE), [page]);
  const res = useResource(fetcher);
  const { reload, mutate, loading, error } = res;
  const users = res.data?.data ?? null;
  const meta = res.data?.meta ?? null;
  const setUsers = (fn: (l: AdminUser[] | null) => AdminUser[] | null) =>
    mutate((prev) => (prev ? { ...prev, data: fn(prev.data) ?? prev.data } : prev));

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (users ?? []).filter((u) => {
      if (roleFilter !== ALL && u.role !== roleFilter) return false;
      if (!q) return true;
      return [u.name, u.phone, u.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [users, query, roleFilter]);

  const selected = users?.find((u) => u.user_id === selectedId) ?? null;

  async function changeRole(u: AdminUser, role: Role) {
    const prev = u.role;
    setUsers((l) => l && l.map((x) => (x.user_id === u.user_id ? { ...x, role } : x)));
    try {
      await updateUserRole(u.user_id, role);
      notify("success", t("roleDialog.done", { name: u.name, role: c(`roles.${role}`) }));
    } catch (e) {
      setUsers((l) => l && l.map((x) => (x.user_id === u.user_id ? { ...x, role: prev } : x)));
      notify("danger", t("roleDialog.failed", { name: u.name, role: c(`roles.${prev}`) }), e instanceof Error ? e.message : undefined);
    }
  }

  const filtering = query.trim() !== "" || roleFilter !== ALL;

  return (
    <>
      <PageHeader
        title={t("staff.title")}
        description={t("staff.description")}
        actions={
          <Button onClick={() => setCreating(true)} disabled={!isAdmin} aria-describedby={!isAdmin ? "staff-add-why" : undefined}>
            <HugeiconsIcon icon={UserAdd01Icon} size={16} aria-hidden="true" />
            {t("staff.new")}
          </Button>
        }
      />
      <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
        {!isAdmin ? (
          <p id="staff-add-why" role="note" className="rounded-control border border-line-strong bg-sunken p-3 text-sm text-ink-2">
            {t("staff.readOnly")}
          </p>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("staff.searchLabel")} className="min-w-56 flex-1 basis-64">
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("staff.searchPlaceholder")} autoComplete="off" />
          </Field>
          <Field label={t("staff.roleFilter")} className="min-w-44 basis-52">
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("staff.allRoles")}</SelectItem>
                {ALL_ROLES.map((r) => <SelectItem key={r} value={r}>{c(`roles.${r}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <p className="text-xs text-ink-3">{t("staff.filterScope")}</p>

        {error && users ? <AdminError error={error} title={t("staff.loadFailed")} onRetry={reload} className="py-2" /> : null}

        {!users && loading ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label={c("states.loading")}>
            {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}
          </div>
        ) : !users ? (
          <AdminError error={error} title={t("staff.loadFailed")} onRetry={reload} />
        ) : users.length === 0 ? (
          <EmptyState
            icon={<HugeiconsIcon icon={UserGroupIcon} size={28} aria-hidden="true" />}
            title={t("staff.emptyTitle")}
            body={t("staff.emptyBody")}
            action={isAdmin ? <Button onClick={() => setCreating(true)}>{t("staff.new")}</Button> : undefined}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            title={t("staff.noMatch")}
            action={<Button variant="secondary" onClick={() => { setQuery(""); setRoleFilter(ALL); }}>{c("actions.clear")}</Button>}
          />
        ) : (
          <Table aria-label={t("staff.list")} aria-busy={loading}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("staff.columns.name")}</TableHead>
                <TableHead>{t("staff.columns.role")}</TableHead>
                <TableHead>{t("staff.columns.district")}</TableHead>
                <TableHead>{t("staff.columns.verified")}</TableHead>
                <TableHead>{t("staff.columns.reliability")}</TableHead>
                <TableHead><span className="sr-only">{t("staff.columns.actions")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((u) => (
                <TableRow key={u.user_id} selected={u.user_id === selectedId}>
                  <TableCell className="min-w-40">
                    <span className="block break-words font-medium text-ink">{u.name}</span>
                    <span className="block break-all text-xs text-ink-3">{u.email ?? u.phone ?? ""}</span>
                  </TableCell>
                  <TableCell><RoleBadge role={u.role} /></TableCell>
                  <TableCell>{u.district_id != null ? t("staff.district", { id: u.district_id }) : t("staff.noDistrict")}</TableCell>
                  <TableCell>
                    <StateChip
                      icon={u.is_verified ? CheckmarkCircle02Icon : HelpCircleIcon}
                      tone={u.is_verified ? "ok" : "neutral"}
                      label={u.is_verified ? t("staff.verified") : t("staff.unverified")}
                    />
                  </TableCell>
                  <TableCell className="text-sm">
                    {u.reports_confirmed + u.reports_rejected === 0
                      ? t("staff.noReports")
                      : t("staff.reports", { confirmed: f.number(u.reports_confirmed), rejected: f.number(u.reports_rejected) })}
                  </TableCell>
                  <TableCell>
                    <Button variant="secondary" size="sm" onClick={() => setSelectedId(u.user_id)}>
                      {c("actions.viewDetails")}
                      <span className="sr-only"> {u.name}</span>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {users && meta ? (
          <>
            {filtering ? <p className="text-xs text-ink-3" aria-live="polite">{t("staff.showing", { shown: shown.length, total: users.length })}</p> : null}
            <Pager page={meta.page} pages={meta.pages} total={meta.total} busy={loading} onPage={setPage} />
          </>
        ) : null}
      </div>

      <UserDetailSheet user={selected} canManage={isAdmin} selfId={me?.user_id ?? null} onClose={() => setSelectedId(null)} onChangeRole={changeRole} />
      <CreateStaffSheet open={creating} onOpenChange={setCreating} onCreated={() => { setPage(1); reload(); }} />
    </>
  );
}
