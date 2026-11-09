"use client";

import { useCallback, useEffect, useState } from "react";
import { DeleteButton } from "@/components/command/DeleteButton";
import { createVehicle, deleteVehicle, fetchVehicles } from "@/lib/api/fleet";
import type { Vehicle, VehicleStatus, VehicleType } from "@/lib/types/api";
import { IconTruck, IconCheck, IconPlus } from "@/components/marketing/icons";
import { Chip, Empty, ErrorBar, Field, PageShell, RowSkeleton, Segmented, Stat, StatStrip, Surface, SurfaceHead, TONE } from "@/components/ui/ix";

// Mirrors server/src/modules/vehicles/vehicle.validation.js#VEHICLE_TYPES/
// VEHICLE_STATUSES — keep in sync if that enum changes.
const VEHICLE_TYPES: VehicleType[] = ["truck", "mini_truck", "pickup", "motorcycle", "boat", "other"];
const VEHICLE_STATUSES: VehicleStatus[] = ["available", "on_trip", "maintenance", "offline"];

const STATUS_COLOR: Record<VehicleStatus, string> = {
  available: TONE.green,
  on_trip: TONE.sky,
  maintenance: TONE.amber,
  offline: TONE.slate,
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

  const [filter, setFilter] = useState<"all" | VehicleStatus>("all");
  const count = (st: VehicleStatus) => vehicles.filter((v) => v.status === st).length;
  const shown = filter === "all" ? vehicles : vehicles.filter((v) => v.status === filter);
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
    <PageShell
      eyebrow="Fleet registry"
      title="Fleet"
      subtitle="Register a truck before it can be assigned to a shipment on Dispatch."
      actions={
        <button onClick={load} disabled={loading} className="ix-btn ix-btn-quiet ix-btn-sm">
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      }
    >
      <StatStrip>
        <Stat label="Registered" value={vehicles.length} sub="vehicles in your district" tone="teal" />
        <Stat label="Available" value={count("available")} sub="ready to assign" tone="green" />
        <Stat label="On trip" value={count("on_trip")} sub="currently moving" tone="sky" />
        <Stat label="Out of service" value={count("maintenance") + count("offline")} sub="maintenance or offline" tone="amber" />
      </StatStrip>

      {loadError && <ErrorBar message={loadError} onRetry={load} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Surface pad className="ix-sticky flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">Add a vehicle</h2>
            <p className="ix-hint mt-0.5">Dimensions are used to keep oversize loads off weak bridges.</p>
          </div>

          <Field label="Registration number">
            <input value={regNo} onChange={(e) => setRegNo(e.target.value)} placeholder="AS01AB1234" className="ix-input" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select value={type} onChange={(e) => setType(e.target.value as VehicleType)} className="ix-select">
                {VEHICLE_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select value={status} onChange={(e) => setStatus(e.target.value as VehicleStatus)} className="ix-select">
                {VEHICLE_STATUSES.map((st) => <option key={st} value={st}>{label(st)}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Field label="GVW (t)"><input type="number" value={gvwTonnes} onChange={(e) => setGvwTonnes(e.target.value)} className="ix-input" /></Field>
            <Field label="Height (m)"><input type="number" value={heightM} onChange={(e) => setHeightM(e.target.value)} className="ix-input" /></Field>
            <Field label="Width (m)"><input type="number" value={widthM} onChange={(e) => setWidthM(e.target.value)} className="ix-input" /></Field>
          </div>

          <button onClick={submit} disabled={!canSubmit} className="ix-btn ix-btn-primary w-full">
            <IconPlus />
            {creating ? "Adding…" : "Add vehicle"}
          </button>

          {createError && <p className="text-[12px] text-red-600">{createError}</p>}
          {created && (
            <div className="ix-note flex items-center gap-1.5 font-semibold">
              <IconCheck className="h-3.5 w-3.5" /> {created.reg_no} added
            </div>
          )}
        </Surface>

        <Surface>
          <SurfaceHead
            title="Vehicles"
            hint={`${shown.length} of ${vehicles.length} shown`}
            right={
              <Segmented
                label="Filter by status"
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "all", label: "All", count: vehicles.length },
                  { id: "available", label: "Available", count: count("available") },
                  { id: "on_trip", label: "On trip", count: count("on_trip") },
                  { id: "maintenance", label: "Service", count: count("maintenance") },
                ]}
              />
            }
          />
          {loading && vehicles.length === 0 ? (
            <RowSkeleton />
          ) : shown.length === 0 ? (
            <Empty title={vehicles.length === 0 ? "No vehicles yet" : "Nothing matches this filter"} hint={vehicles.length === 0 ? "Add your first truck using the form." : "Try a different status."} icon={<IconTruck className="h-5 w-5" />} />
          ) : (
            <div className="ix-list">
              {shown.map((v) => (
                <div key={v.vehicle_id} className="ix-row" style={{ ["--rail" as string]: STATUS_COLOR[v.status] }}>
                  <span className="ix-icon-tile" style={{ ["--c" as string]: STATUS_COLOR[v.status] }}><IconTruck /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="ix-row-title">{v.reg_no}</h3>
                      <Chip color={STATUS_COLOR[v.status]}>{label(v.status)}</Chip>
                    </div>
                    <div className="ix-row-meta">
                      <span className="capitalize">{label(v.type)}</span>
                      {v.gvw_tonnes != null && <span>{v.gvw_tonnes} t GVW</span>}
                      {v.height_m != null && <span>{v.height_m} m high</span>}
                      <span>{v.current_driver?.name ?? "No driver assigned"}</span>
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
          )}
        </Surface>
      </div>
    </PageShell>
  );
}