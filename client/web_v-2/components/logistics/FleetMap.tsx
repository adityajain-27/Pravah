"use client";

import { MapCanvas, TruckMarker, useTripTrack } from "@/components/map";
import { useT } from "@/lib/i18n";
import type { Trip } from "@/lib/types/api";
import { useRouter } from "next/navigation";

export const FLEET_MAP_CAP = 30;

function LiveTruck({ trip, onSelect }: { trip: Trip; onSelect: () => void }) {
  const track = useTripTrack(trip.trip_id);
  return <TruckMarker tripId={trip.trip_id} position={track.position} heading={track.heading} stale={track.stale} onSelect={onSelect} />;
}

/** Trucks appear once the socket delivers a ping: there is no position seed, so none is invented. */
export function FleetMap({ trips }: { trips: Trip[] }) {
  const t = useT("logistics");
  const router = useRouter();
  const shown = trips.slice(0, FLEET_MAP_CAP);
  return (
    <div className="flex flex-col gap-1">
      <div className="h-72 overflow-hidden rounded-panel border border-line md:h-80">
        <MapCanvas>
          {shown.map((trip) => (
            <LiveTruck key={trip.trip_id} trip={trip} onSelect={() => router.push(`/trips/${trip.trip_id}`)} />
          ))}
        </MapCanvas>
      </div>
      <p className="text-xs text-ink-3">
        {trips.length > FLEET_MAP_CAP ? t("fleet.mapCapped", { shown: FLEET_MAP_CAP, total: trips.length }) : t("fleet.mapNote")}
      </p>
    </div>
  );
}
