import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";

// Scoped to the marketing site only (/ and /live-map) — this used to wrap
// the whole app in the root layout, which meant Lenis's global wheel
// hijacking (smoothWheel: true) fought every Leaflet map's own zoom/pan
// handling on every dashboard page, and made native scroll feel broken
// everywhere else too. Login and (dashboard)/* stay native-scroll.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <SmoothScrollProvider>{children}</SmoothScrollProvider>;
}
