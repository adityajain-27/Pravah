"use client";

import { useCallback, useEffect, useState } from "react";
import { CommandNav } from "@/components/command/CommandNav";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createVehicle, deleteVehicle, fetchVehicles } from "@/lib/api/fleet";
import type { Vehicle, VehicleStatus, VehicleType } from "@/lib/types/api";
import { IconTruck, IconCheck, IconPlus } from "@/components/marketing/icons";

// Mirrors server/src/modules/vehicles/vehicle.validation.js#VEHICLE_TYPES/
// VEHICLE_STATUSES — keep in sync if that enum changes.
const VEHICLE_TYPES: VehicleType[] = ["truck", "mini_truck", "pickup", "motorcycle", "boat", "other"];
const VEHICLE_STATUSES: VehicleStatus[] = ["available", "on_trip", "maintenance", "offline"];

const STATUS_STYLE: Record<VehicleStatus, string> = {
  available: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  on_trip: "bg-sky-50 text-sky-600 ring-sky-100",
  maintenance: "bg-amber-50 text-amber-600 ring-amber-100",
  offline: "bg-neutral-50 text-neutral-500 ring-neutral-100",
};

const label = (s: string) => s.replace(/_/g, " ");

export default function FleetPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [regNo, setRegNo] = useState("");
  const [type, setType] = useState<VehicleType>("truck");
  const [status, setStatus] = useState<VehicleStatus>("available");
  const [gvwTonnes, setGvwTonnes] = useState("");
  const [heightM, setHeightM] = useState("");
  const [widthM, setWidthM] = useState("");

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<Vehicle | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setVehicles(await fetchVehicles());
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load vehicles.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const canSubmit = regNo.trim().length >= 4 && !creating;

  const submit = async () => {
    if (!canSubmit) return;
    setCreating(true);
    setCreateError(null);
    setCreated(null);
    try {
      const vehicle = await createVehicle({
        reg_no: regNo.trim(),
        type,
        status,
        gvw_tonnes: gvwTonnes ? Number(gvwTonnes) : undefined,
        height_m: heightM ? Number(heightM) : undefined,
        width_m: widthM ? Number(widthM) : undefined,
      });
      setCreated(vehicle);
      setRegNo("");
      setGvwTonnes("");
      setHeightM("");
      setWidthM("");
      await load();
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : "Vehicle creation failed.");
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
            <h1 className="text-[20px] font-semibold text-neutral-900">Fleet</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Register a truck before it can be assigned to a shipment on Dispatch.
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
              New vehicle
            </h2>

            <Field label="Registration number">
              <input
                value={regNo}
                onChange={(e) => setRegNo(e.target.value)}
                placeholder="AS01AB1234"
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <Field label="Type">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as VehicleType)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                {VEHICLE_TYPES.map((t) => (
                  <option key={t} value={t}>{label(t)}</option>
                ))}
              </select>
            </Field>

            <Field label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VehicleStatus)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                {VEHICLE_STATUSES.map((s) => (
                  <option key={s} value={s}>{label(s)}</option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-3 gap-2">
              <Field label="GVW (t)">
                <input
                  type="number"
                  value={gvwTonnes}
                  onChange={(e) => setGvwTonnes(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
                />
              </Field>
              <Field label="Height (m)">
                <input
                  type="number"
                  value={heightM}
                  onChange={(e) => setHeightM(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
                />
              </Field>
              <Field label="Width (m)">
                <input
                  type="number"
                  value={widthM}
                  onChange={(e) => setWidthM(e.target.value)}
                  className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
                />
              </Field>
            </div>

            <button
              onClick={submit}
              disabled={!canSubmit}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-full bg-teal-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconPlus className="h-3.5 w-3.5" />
              {creating ? "Adding…" : "Add vehicle"}
            </button>

            {createError && <p className="text-[11.5px] text-red-600">{createError}</p>}

            {created && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-800 ring-1 ring-emerald-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <IconCheck className="h-3.5 w-3.5" /> {created.reg_no} added
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              Vehicles ({vehicles.length})
            </h2>

            {loading && vehicles.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                Loading…
              </div>
            )}

            {!loading && vehicles.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                No vehicles yet. Add one on the left.
              </div>
            )}

            {vehicles.map((v) => (
              <div key={v.vehicle_id} className="glass-panel-light flex items-center gap-3 rounded-2xl p-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                  <IconTruck className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-[13.5px] font-semibold text-neutral-900">{v.reg_no}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${STATUS_STYLE[v.status]}`}>
                      {label(v.status)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                    <span>{label(v.type)}</span>
                    {v.gvw_tonnes != null && <span>{v.gvw_tonnes}t</span>}
                    {v.current_driver?.name && <span>{v.current_driver.name}</span>}
                  </div>
                </div>
                <DeleteButton
                  what={`vehicle ${v.reg_no}`}
                  warning="Deletes the vehicle, its GPS history and any trips using it."
                  onDelete={async () => { await deleteVehicle(v.vehicle_id); await load(); }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11.5px] font-medium text-neutral-500">{label}</span>
      {children}
    </label>
  );
}
