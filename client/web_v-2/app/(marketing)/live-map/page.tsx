import type { Metadata } from "next";
import { LiveMapView } from "@/components/livemap/LiveMapView";

export const metadata: Metadata = {
  title: "Live map | PRAVAH",
  description: "Public map of North East road status and active disruptions, with the confidence behind each one.",
};

export default function LiveMapPage() {
  return <LiveMapView />;
}
