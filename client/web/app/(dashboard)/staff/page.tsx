"use client";

import { useCallback, useEffect, useState } from "react";
import { CommandNav } from "@/components/command/CommandNav";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createStaff, deleteStaff, fetchStaff } from "@/lib/api/staff";
import type { UserSummary } from "@/lib/types/api";
import { ROLE_LABEL } from "@/lib/roles";
import { IconUsers, IconCheck, IconPlus } from "@/components/marketing/icons";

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
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Staff</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Create a driver or field officer account. Self-registration can never grant these
              roles — this is the only way one gets made.
            </p>
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="rounded-full bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-neutral-500 ring-1 ring-neutral-200 hover:text-neutral-900 disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {loadError && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-[12.5px] text-red-700 ring-1 ring-red-100">
            <span>{loadError}</span>
            <button onClick={load} className="font-semibold">Retry</button>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_1fr]">
          <div className="glass-panel-light flex flex-col gap-4 rounded-2xl p-4 lg:sticky lg:top-6 self-start">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              New account
            </h2>

            <Field label="Name">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <Field label="Phone" hint="phone or email required">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <Field label="Password" hint="min 8 characters">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <Field label="Role">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                ))}
              </select>
            </Field>

            <button
              onClick={submit}
              disabled={!canSubmit}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-full bg-teal-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconPlus className="h-3.5 w-3.5" />
              {creating ? "Creating…" : "Create account"}
            </button>

            {createError && <p className="text-[11.5px] text-red-600">{createError}</p>}

            {created && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-800 ring-1 ring-emerald-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <IconCheck className="h-3.5 w-3.5" /> {created.name} created
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              Staff ({staff.length})
            </h2>

            {loading && staff.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                Loading…
              </div>
            )}

            {!loading && staff.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                No staff yet. Create one on the left.
              </div>
            )}

            {staff.map((u) => (
              <div key={u.user_id} className="glass-panel-light flex items-center gap-3 rounded-2xl p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                  <IconUsers className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[13.5px] font-semibold text-neutral-900">{u.name}</h3>
                    <span className="rounded-full bg-neutral-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500 ring-1 ring-inset ring-neutral-100">
                      {ROLE_LABEL[u.role]}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                    {u.phone && <span>{u.phone}</span>}
                    {u.email && <span>{u.email}</span>}
                  </div>
                </div>
                {u.role !== "admin" && (
                  <DeleteButton
                    what={`account ${u.name}`}
                    warning="Deletes the account and any trips they were driving."
                    onDelete={async () => { await deleteStaff(u.user_id); await load(); }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between">
        <span className="text-[11.5px] font-medium text-neutral-500">{label}</span>
        {hint && <span className="text-[10.5px] text-neutral-400">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
