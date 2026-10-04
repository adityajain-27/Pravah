import type { Metadata } from "next";
import { Landing } from "@/components/marketing/Landing";

export const metadata: Metadata = {
  title: "PRAVAH: know which North East roads are failing",
  description:
    "Live road and bridge disruptions across the North East, with the evidence behind each one and freight rerouted before it is stuck.",
};

export default function HomePage() {
  return <Landing />;
}
