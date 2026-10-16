"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CommandNav } from "@/components/command/CommandNav";
import {
  assignTrip,
  fetchAvailableVehicles,
  fetchDrivers,
  fetchPendingShipments,
  fetchTrips,
  deleteTrip,
} from "@/lib/api/dispatch";
import type { RoutePriority, Shipment, Trip, UserSummary, Vehicle } from "@/lib/types/api";
import { DeleteButton } from "@/components/command/DeleteButton";
import { TripRoutePanel } from "@/components/command/TripRoutePanel";
import { IconTruck, IconClock, IconMapPin, IconCheck } from "@/components/marketing/icons";
import { useDashboardStore } from "@/store/dashboardStore";

const PRIORITY_STYLE: Record<RoutePriority, string> = {
  emergency: "bg-red-50 text-red-600 ring-red-100",
  essential: "bg-amber-50 text-amber-600 ring-amber-100",
  general: "bg-neutral-50 text-neutral-500 ring-neutral-100",
};

const TRIP_STATUS_STYLE: Record<Trip["status"], string> = {
  assigned: "bg-sky-50 text-sky-600 ring-sky-100",
  in_transit: "bg-emerald-50 text-emerald-600 ring-emerald-100",
  delayed: "bg-amber-50 text-amber-600 ring-amber-100",
  delivered: "bg-neutral-50 text-neutral-500 ring-neutral-100",
};

const label = (s: string) => s.replace(/_/g, " ");

function fmtLatLng(p: { lat: number; lng: number } | null) {
  return p ? `${p.lat.toFixed(3)}, ${p.lng.toFixed(3)}` : "—";
}

function fmtWhen(iso: string | null) {
  if (!iso) return "Depart now";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

// datetime-local wants "YYYY-MM-DDTHH:mm" in *local* time, and gives it
// back the same way — so it's parsed as local and converted to a real
// instant with toISOString() before it goes to the API, which stores UTC.
function localInputToIso(value: string): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export default function DispatchPage() {
  // RouteMapView draws each active disruption's affected-area buffer on the
  // per-trip map below, and needs the live socket connection for the
  // "disruption:rerouted" toast (a disruption logged from THIS page's
  // LogDisruptionDialog reroutes trucks in the background — without an
  // open connection here, that toast would only ever reach Command Center).
  // connect() covers both: it calls refreshDisruptions itself and opens
  // the socket, same as command-center/page.tsx and reports/page.tsx do.
  const connect = useDashboardStore((s) => s.connect);
  // Length only, not the array itself — a toast firing is the signal that a
  // reroute batch just finished (incidents.service.js#rerouteTrucksNearDisruption
  // already wrote current_route_geom on every rerouted trip's row), but
  // nothing before this re-fetched trips on that event. Without it, an open
  // Dispatch page/TripRoutePanel kept showing the pre-reroute route until
  // someone manually hit Refresh or Re-route, even though the DB and the
  // toast both already reflected the new path.
  const rerouteToastCount = useDashboardStore((s) => s.rerouteToasts.length);

  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<UserSummary[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [shipmentId, setShipmentId] = useState<number | null>(null);
  const [vehicleId, setVehicleId] = useState<number | null>(null);
  const [driverId, setDriverId] = useState<string>("");
  const [departure, setDeparture] = useState<string>("");

  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assigned, setAssigned] = useState<Trip | null>(null);

  // Which trip's route is open on the board. Held as an id, not the object,
  // so a refresh re-reads the fresh row instead of pinning a stale copy.
  const [openTripId, setOpenTripId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      // Independent reads, so all four go out at once. Promise.all (not
      // allSettled) on purpose: if the fleet list fails there's nothing
      // useful to dispatch with, and a half-populated form would let an
      // officer submit an assignment that can't succeed.
      // Each list paints as soon as ITS request lands (trips is the biggest
      // block on the page, so it must not wait for the slowest of the four).
      await Promise.all([
        fetchPendingShipments().then(setShipments),
        fetchAvailableVehicles().then(setVehicles),
        fetchDrivers().then(setDrivers),
        fetchTrips().then(setTrips),
      ]);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load dispatch data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const disconnect = connect();
    return disconnect;
  }, [connect]);
  // Skips the very first render (count starts at 0, nothing to react to
  // yet) — only re-fetches when a NEW toast is pushed while this page is
  // open. Deferred via setTimeout, same as TripRoutePanel.tsx's load()
  // effect: load() sets state on its first line, and calling that
  // synchronously inside an effect body cascades a render
  // (react-hooks/set-state-in-effect).
  useEffect(() => {
    if (rerouteToastCount === 0) return;
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [rerouteToastCount, load]);

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.shipment_id === shipmentId) ?? null,
    [shipments, shipmentId],
  );

  const canSubmit = shipmentId != null && vehicleId != null && driverId !== "" && !assigning;

  const submit = async () => {
    if (!canSubmit) return;
    setAssigning(true);
    setAssignError(null);
    setAssigned(null);
    try {
      const trip = await assignTrip({
        shipment_id: shipmentId!,
        vehicle_id: vehicleId!,
        driver_id: driverId,
        scheduled_departure_at: localInputToIso(departure),
      });
      setAssigned(trip);
      // Open the new trip straight away — the first thing an officer wants to
      // see after dispatching is the road the driver was just sent down.
      setOpenTripId(trip.trip_id);
      // Clear the picks — the shipment is no longer pending and the
      // vehicle is no longer available, so both drop out of the reloaded
      // lists and a stale selection would point at nothing.
      setShipmentId(null);
      setVehicleId(null);
      setDriverId("");
      setDeparture("");
      await load();
    } catch (e) {
      setAssignError(e instanceof Error ? e.message : "Assignment failed.");
    } finally {
      setAssigning(false);
    }
  };

  return (
    <div className="bg-command flex min-h-dvh flex-col">
      <CommandNav />
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[20px] font-semibold text-neutral-900">Dispatch</h1>
            <p className="mt-0.5 text-[13px] text-neutral-500">
              Assign a pending shipment to a vehicle and driver. The route is computed on
              assignment and pushed straight to the driver&apos;s app.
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
          {/* ── Assign panel ─────────────────────────────────── */}
          <div className="glass-panel-light flex flex-col gap-4 rounded-2xl p-4 lg:sticky lg:top-6 self-start">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              New assignment
            </h2>

            <Field label="Shipment" hint={`${shipments.length} pending`}>
              <select
                value={shipmentId ?? ""}
                onChange={(e) => setShipmentId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                <option value="">Select a shipment…</option>
                {shipments.map((s) => (
                  <option key={s.shipment_id} value={s.shipment_id}>
                    #{s.shipment_id} · {label(s.commodity_type)}
                    {s.priority ? ` · ${s.priority}` : ""}
                  </option>
                ))}
              </select>
            </Field>

            {selectedShipment && (
              <div className="rounded-xl bg-neutral-50 px-3 py-2.5 text-[11.5px] text-neutral-500">
                <div className="flex items-center gap-1.5">
                  <IconMapPin className="h-3 w-3 shrink-0" />
                  <span>From {fmtLatLng(selectedShipment.origin)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <IconMapPin className="h-3 w-3 shrink-0" />
                  <span>To {fmtLatLng(selectedShipment.dest)}</span>
                </div>
                {selectedShipment.priority && (
                  <span className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${PRIORITY_STYLE[selectedShipment.priority]}`}>
                    {selectedShipment.priority}
                  </span>
                )}
              </div>
            )}

            <Field label="Vehicle" hint={`${vehicles.length} available`}>
              <select
                value={vehicleId ?? ""}
                onChange={(e) => setVehicleId(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                <option value="">Select a vehicle…</option>
                {vehicles.map((v) => (
                  <option key={v.vehicle_id} value={v.vehicle_id}>
                    {v.reg_no} · {label(v.type)}
                    {v.gvw_tonnes ? ` · ${v.gvw_tonnes}t` : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Driver" hint={`${drivers.length} on roster`}>
              <select
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              >
                <option value="">Select a driver…</option>
                {drivers.map((d) => (
                  <option key={d.user_id} value={d.user_id}>
                    {d.name}{d.phone ? ` · ${d.phone}` : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Departure" hint="blank = depart now">
              <input
                type="datetime-local"
                value={departure}
                onChange={(e) => setDeparture(e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[13px] text-neutral-900 outline-none focus:border-teal-400"
              />
            </Field>

            <button
              onClick={submit}
              disabled={!canSubmit}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-full bg-teal-600 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <IconTruck className="h-3.5 w-3.5" />
              {assigning ? "Assigning…" : "Assign to driver"}
            </button>

            {/* Every "nothing to pick" case names the missing prerequisite —
                an empty dropdown with no explanation is the kind of thing
                that stalls a demo. */}
            {!loading && shipments.length === 0 && (
              <p className="text-[11.5px] text-neutral-400">
                No pending shipments. A shipment must exist and be pending before it can be dispatched.
              </p>
            )}
            {!loading && vehicles.length === 0 && (
              <p className="text-[11.5px] text-neutral-400">
                No available vehicles — every vehicle is already on a trip, in maintenance, or offline.
              </p>
            )}
            {!loading && drivers.length === 0 && (
              <p className="text-[11.5px] text-neutral-400">
                No users with the driver role are visible to your district.
              </p>
            )}
            {assignError && <p className="text-[11.5px] text-red-600">{assignError}</p>}

            {assigned && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] text-emerald-800 ring-1 ring-emerald-100">
                <div className="flex items-center gap-1.5 font-semibold">
                  <IconCheck className="h-3.5 w-3.5" /> Trip #{assigned.trip_id} assigned
                </div>
                <p className="mt-1 text-emerald-700">
                  {assigned.origin_name ?? "Origin"} → {assigned.destination_name ?? "Destination"}
                  {assigned.distance_km != null ? ` · ${assigned.distance_km} km` : ""}
                </p>
                <p className="mt-0.5 text-[11.5px] text-emerald-600">
                  {fmtWhen(assigned.scheduled_departure_at)} · sent to the driver&apos;s app
                </p>
              </div>
            )}
          </div>

          {/* ── Trip board ───────────────────────────────────── */}
          <div className="flex flex-col gap-3">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-neutral-400">
              Trips ({trips.length})
            </h2>

            {loading && trips.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                Loading…
              </div>
            )}

            {!loading && trips.length === 0 && (
              <div className="glass-panel-light rounded-2xl px-6 py-12 text-center text-[13px] text-neutral-400">
                No trips yet. Assign one on the left.
              </div>
            )}

            {/* Clicking a card opens that trip's route below it. Only one is
                open at a time — each open panel may fire a live routing call,
                and the officer is looking at one trip anyway. */}
            {trips.map((t) => {
              const open = openTripId === t.trip_id;
              return (
                <div key={t.trip_id} className="flex flex-col gap-3">
                  <button
                    type="button"
                    onClick={() => setOpenTripId(open ? null : t.trip_id)}
                    aria-expanded={open}
                    className={`glass-panel-light flex w-full flex-col gap-2.5 rounded-2xl p-4 text-left transition-shadow hover:ring-1 hover:ring-teal-200 sm:flex-row sm:items-center ${open ? "ring-2 ring-teal-300" : ""}`}
                  >
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">
                      <IconTruck className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[13.5px] font-semibold text-neutral-900">
                          {t.origin_name ?? "Origin"} → {t.destination_name ?? "Destination"}
                        </h3>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ring-inset ${TRIP_STATUS_STYLE[t.status]}`}>
                          {label(t.status)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-neutral-400">
                        <span>TR-{t.trip_id}</span>
                        <span>{t.driver?.name ?? "—"}</span>
                        <span>{t.vehicle?.reg_no ?? "—"}</span>
                        {t.shipment && <span>{label(t.shipment.commodity_type)}</span>}
                        {t.distance_km != null && <span>{t.distance_km} km</span>}
                        <span className="flex items-center gap-1">
                          <IconClock className="h-3 w-3" /> {fmtWhen(t.scheduled_departure_at)}
                        </span>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11.5px] font-medium text-teal-600">
                      {open ? "Hide route" : "View route"}
                    </span>
                    <div className="-mt-1 flex justify-end">
                    <DeleteButton
                      what={`trip TR-${t.trip_id}`}
                      warning="Deletes the trip and frees its vehicle and shipment."
                      onDelete={async () => { if (open) setOpenTripId(null); await deleteTrip(t.trip_id); await load(); }}
                    />
                  </div>
                  </button>
                  
                  {open && (
                    <>
                      <Link href={`/trips/${t.trip_id}`} className="-mb-1 self-end text-[11.5px] font-medium text-teal-600 hover:text-teal-500">
                        Open full trip details
                      </Link>
                      <TripRoutePanel trip={t} onRouteRetried={load} />
                    </>
                  )}
                </div>
              );
            })}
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