"use client";

import { TruckMarker, useTripTrack } from "@/components/map";
import type { Trip } from "@/lib/types/api";

function TripTruck({ tripId }: { tripId: number }) {
  const track = useTripTrack(tripId);
  // No ping yet means no marker: positions are never invented.
  return <TruckMarker tripId={tripId} position={track.position} heading={track.heading} stale={track.stale} />;
}

/** Must render inside MapCanvas. The caller caps `trips`. */
export function TruckLayer({ trips }: { trips: Trip[] }) {
  return (
    <>
      {trips.map((tr) => (
        <TripTruck key={tr.trip_id} tripId={tr.trip_id} />
      ))}
    </>
  );
}
