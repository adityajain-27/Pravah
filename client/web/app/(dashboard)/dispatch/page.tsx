"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import { Chip, Empty, ErrorBar, Field, PageShell, RowSkeleton, Stat, StatStrip, Surface, SurfaceHead, TONE } from "@/components/ui/ix";

const PRIORITY_COLOR: Record<RoutePriority, string> = {
  emergency: TONE.red,
  essential: TONE.amber,
  general: TONE.slate,
};

const TRIP_COLOR: Record<Trip["status"], string> = {
  assigned: TONE.sky,
  in_transit: TONE.green,
  delayed: TONE.amber,
  delivered: TONE.slate,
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

  const live = trips.filter((t) => t.status === "in_transit").length;
  const delayed = trips.filter((t) => t.status === "delayed").length;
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
    <PageShell
      eyebrow="Dispatch desk"
      title="Dispatch"
      subtitle="Assign a pending shipment to a vehicle and driver. The route is computed on assignment and pushed straight to the driver's app."
      width="wide"
      actions={<button onClick={load} disabled={loading} className="ix-btn ix-btn-quiet ix-btn-sm">{loading ? "Refreshing…" : "Refresh"}</button>}
    >
      <StatStrip>
        <Stat label="Pending shipments" value={shipments.length} sub="waiting for a truck" tone="amber" />
        <Stat label="Vehicles free" value={vehicles.length} sub="available to assign" tone="green" />
        <Stat label="In transit" value={live} sub={delayed ? `${delayed} delayed` : "on schedule"} tone={delayed ? "amber" : "sky"} />
        <Stat label="Trips" value={trips.length} sub="all statuses" tone="teal" />
      </StatStrip>

      {loadError && <ErrorBar message={loadError} onRetry={load} />}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Surface pad className="ix-sticky flex flex-col gap-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[color:var(--ix-ink)]">New assignment</h2>
            <p className="ix-hint mt-0.5">Pick a shipment, a vehicle and a driver.</p>
          </div>

          <Field label="Shipment" hint={`${shipments.length} pending`}>
            <select value={shipmentId ?? ""} onChange={(e) => setShipmentId(e.target.value ? Number(e.target.value) : null)} className="ix-select">
              <option value="">Select a shipment…</option>
              {shipments.map((s) => (
                <option key={s.shipment_id} value={s.shipment_id}>
                  #{s.shipment_id} · {label(s.commodity_type)}{s.priority ? ` · ${s.priority}` : ""}
                </option>
              ))}
            </select>
          </Field>

          {selectedShipment && (
            <div className="rounded-xl bg-[color:var(--ix-inset)] px-3.5 py-3 text-[12px] text-[color:var(--ix-ink-2)]">
              <div className="flex items-center gap-2"><IconMapPin className="h-3.5 w-3.5 shrink-0 text-[color:var(--ix-accent)]" /><span>From <span className="ix-mono">{fmtLatLng(selectedShipment.origin)}</span></span></div>
              <div className="mt-1.5 flex items-center gap-2"><IconMapPin className="h-3.5 w-3.5 shrink-0 text-red-500" /><span>To <span className="ix-mono">{fmtLatLng(selectedShipment.dest)}</span></span></div>
              {selectedShipment.priority && <div className="mt-2.5"><Chip color={PRIORITY_COLOR[selectedShipment.priority]}>{selectedShipment.priority}</Chip></div>}
            </div>
          )}

          <Field label="Vehicle" hint={`${vehicles.length} available`}>
            <select value={vehicleId ?? ""} onChange={(e) => setVehicleId(e.target.value ? Number(e.target.value) : null)} className="ix-select">
              <option value="">Select a vehicle…</option>
              {vehicles.map((v) => (
                <option key={v.vehicle_id} value={v.vehicle_id}>{v.reg_no} · {label(v.type)}{v.gvw_tonnes ? ` · ${v.gvw_tonnes}t` : ""}</option>
              ))}
            </select>
          </Field>

          <Field label="Driver" hint={`${drivers.length} on roster`}>
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="ix-select">
              <option value="">Select a driver…</option>
              {drivers.map((d) => <option key={d.user_id} value={d.user_id}>{d.name}{d.phone ? ` · ${d.phone}` : ""}</option>)}
            </select>
          </Field>

          <Field label="Departure" hint="blank = depart now">
            <input type="datetime-local" value={departure} onChange={(e) => setDeparture(e.target.value)} className="ix-input" />
          </Field>

          <button onClick={submit} disabled={!canSubmit} className="ix-btn ix-btn-primary w-full">
            <IconTruck />
            {assigning ? "Assigning…" : "Assign to driver"}
          </button>

          {/* Every "nothing to pick" case names the missing prerequisite — an empty dropdown with no explanation stalls a demo. */}
          {!loading && shipments.length === 0 && <p className="ix-hint">No pending shipments. A shipment must exist and be pending before it can be dispatched.</p>}
          {!loading && vehicles.length === 0 && <p className="ix-hint">No available vehicles — every vehicle is on a trip, in maintenance, or offline.</p>}
          {!loading && drivers.length === 0 && <p className="ix-hint">No users with the driver role are visible to your district.</p>}
          {assignError && <p className="text-[12px] text-red-600">{assignError}</p>}

          {assigned && (
            <div className="ix-note space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold"><IconCheck className="h-3.5 w-3.5" /> Trip #{assigned.trip_id} assigned</div>
              <p>{assigned.origin_name ?? "Origin"} → {assigned.destination_name ?? "Destination"}{assigned.distance_km != null ? ` · ${assigned.distance_km} km` : ""}</p>
              <p>{fmtWhen(assigned.scheduled_departure_at)} · sent to the driver&apos;s app</p>
            </div>
          )}
        </Surface>

        <div className="flex min-w-0 flex-col gap-5">
          <Surface>
            <SurfaceHead title="Trips" hint="Open a trip to see its route and live position" />
            {loading && trips.length === 0 ? (
              <RowSkeleton />
            ) : trips.length === 0 ? (
              <Empty title="No trips yet" hint="Assign a shipment on the left and it will show up here." icon={<IconTruck className="h-5 w-5" />} />
            ) : (
              <ul className="ix-list">
                {trips.map((t) => {
                  const open = openTripId === t.trip_id;
                  const c = TRIP_COLOR[t.status];
                  return (
                    <li key={t.trip_id} className="flex flex-col">
                      <div className="ix-row" style={{ ["--rail" as string]: c, background: open ? "rgba(15,159,134,0.05)" : undefined }}>
                        <button
                          type="button"
                          onClick={() => setOpenTripId(open ? null : t.trip_id)}
                          aria-expanded={open}
                          className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                        >
                          <span className="ix-icon-tile" style={{ ["--c" as string]: c }}><IconTruck /></span>
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="ix-row-title">{t.origin_name ?? "Origin"} → {t.destination_name ?? "Destination"}</span>
                              <Chip color={c}>{label(t.status)}</Chip>
                            </span>
                            <span className="ix-row-meta">
                              <span className="ix-mono">TR-{t.trip_id}</span>
                              <span>{t.driver?.name ?? "No driver"}</span>
                              <span>{t.vehicle?.reg_no ?? "No vehicle"}</span>
                              {t.shipment && <span className="capitalize">{label(t.shipment.commodity_type)}</span>}
                              {t.distance_km != null && <span>{t.distance_km} km</span>}
                              <span className="flex items-center gap-1"><IconClock className="h-3 w-3" /> {fmtWhen(t.scheduled_departure_at)}</span>
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-[12px] font-semibold text-[color:var(--ix-accent)] sm:block">{open ? "Hide route" : "View route"}</span>
                        </button>
                        <DeleteButton
                          what={`trip TR-${t.trip_id}`}
                          warning="Deletes the trip and frees its vehicle and shipment."
                          onDelete={async () => { if (open) setOpenTripId(null); await deleteTrip(t.trip_id); await load(); }}
                        />
                      </div>
                      {open && (
                        <div className="flex flex-col gap-3 border-t border-[color:var(--ix-line)] bg-[color:var(--ix-inset)] p-4">
                          <Link href={`/trips/${t.trip_id}`} className="self-end text-[12px] font-semibold text-[color:var(--ix-accent)] hover:underline">Open full trip details</Link>
                          <TripRoutePanel trip={t} onRouteRetried={load} />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Surface>
        </div>
      </div>
    </PageShell>
  );
}