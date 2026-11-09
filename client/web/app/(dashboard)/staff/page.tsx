"use client";

import { useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createStaff, deleteStaff, fetchStaff } from "@/lib/api/staff";
import type { UserSummary } from "@/lib/types/api";
import { ROLE_LABEL } from "@/lib/roles";
import { IconUsers, IconCheck, IconPlus } from "@/components/marketing/icons";
import { Chip, Empty, ErrorBar, Field, PageShell, RowSkeleton, Segmented, Stat, StatStrip, Surface, SurfaceHead, TONE } from "@/components/ui/ix";

// The only two roles POST /users can create — see
// server/src/modules/users/user.validation.js#createSchema. Every other
// role either self-registers (citizen, via POST /auth/register) or is
// promoted later via PATCH /users/:id/role.
const STAFF_ROLES = ["driver", "district_officer"] as const;
type StaffRole = (typeof STAFF_ROLES)[number];

export default function StaffPage() {
  const [staff, setStaff] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("driver");

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<UserSummary | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStaff(await fetchStaff());
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load staff.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const [filter, setFilter] = useState<"all" | "driver" | "district_officer">("all");
  const drivers = staff.filter((u) => u.role === "driver").length;
  const officers = staff.filter((u) => u.role === "district_officer").length;
  const shown = filter === "all" ? staff : staff.filter((u) => u.role === filter);
  const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  const canSubmit =
    name.trim().length >= 2 && (phone.trim() || email.trim()) && password.length >= 8 && !creating;

  const submit = async () => {
    if (!canSubmit) return;
    setCreating(true);
    setCreateError(null);
    setCreated(null);
    try {
      const user = await createStaff({
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        password,
        role,
      });
      setCreated(user);
      setName("");
      setPhone("");
      setEmail("");
      setPassword("");
      await load();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Account creation failed.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <PageShell
      eyebrow="Team"
      title="Staff"
      subtitle="Create a driver or field officer account. Self-registration can never grant these roles — this is the only way one gets made."
      actions={<button onClick={load} disabled={loading} className="ix-btn ix-btn-quiet ix-btn-sm">{loading ? "Refreshing…" : "Refresh"}</button>}
    >
      <StatStrip cols={3}>
        <Stat label="Accounts" value={staff.length} sub="in your district" tone="teal" />
        <Stat label="Drivers" value={drivers} sub="can be assigned trips" tone="sky" />
        <Stat label="Field officers" value={officers} sub="can verify reports" tone="violet" />
      </StatStrip>

      {loadError && <ErrorBar message={loadError} onRetry={load} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Surface pad className="ix-sticky flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">New account</h2>
            <p className="ix-hint mt-0.5">Share the password with them in person; they can change it after signing in.</p>
          </div>

          <Field label="Full name"><input value={name} onChange={(e) => setName(e.target.value)} className="ix-input" autoComplete="off" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone"><input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9876543210" className="ix-input" /></Field>
            <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="ix-input" /></Field>
          </div>
          <p className="ix-hint -mt-2">Phone or email is required.</p>
          <Field label="Password" hint="min 8 characters"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="ix-input" autoComplete="new-password" /></Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)} className="ix-select">
              {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </select>
          </Field>

          <button onClick={submit} disabled={!canSubmit} className="ix-btn ix-btn-primary w-full">
            <IconPlus />
            {creating ? "Creating…" : "Create account"}
          </button>

          {createError && <p className="text-[12px] text-red-600">{createError}</p>}
          {created && <div className="ix-note flex items-center gap-1.5 font-semibold"><IconCheck className="h-3.5 w-3.5" /> {created.name} created</div>}
        </Surface>

        <Surface>
          <SurfaceHead
            title="Team"
            hint={`${shown.length} of ${staff.length} shown`}
            right={
              <Segmented
                label="Filter by role"
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "all", label: "All", count: staff.length },
                  { id: "driver", label: "Drivers", count: drivers },
                  { id: "district_officer", label: "Officers", count: officers },
                ]}
              />
            }
          />
          {loading && staff.length === 0 ? (
            <RowSkeleton />
          ) : shown.length === 0 ? (
            <Empty title={staff.length === 0 ? "No staff yet" : "Nobody in this role"} hint={staff.length === 0 ? "Create the first account using the form." : "Try another filter."} icon={<IconUsers className="h-5 w-5" />} />
          ) : (
            <ul className="ix-list">
              {shown.map((u) => (
                <li key={u.user_id} className="ix-row" style={{ ["--rail" as string]: u.role === "driver" ? TONE.sky : TONE.violet }}>
                  <span className="ix-icon-tile !rounded-full text-[13px] font-bold" style={{ ["--c" as string]: u.role === "driver" ? TONE.sky : TONE.violet }}>
                    {initials(u.name) || <IconUsers />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="ix-row-title">{u.name}</h3>
                      <Chip color={u.role === "driver" ? TONE.sky : TONE.violet}>{ROLE_LABEL[u.role]}</Chip>
                    </div>
                    <div className="ix-row-meta">
                      {u.phone && <span>{u.phone}</span>}
                      {u.email && <span>{u.email}</span>}
                      {!u.phone && !u.email && <span>No contact on file</span>}
                    </div>
                  </div>
                  {u.role !== "admin" && (
                    <DeleteButton
                      what={`account ${u.name}`}
                      warning="Deletes the account and any trips they were driving."
                      onDelete={async () => { await deleteStaff(u.user_id); await load(); }}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Surface>
      </div>
    </PageShell>
  );
}