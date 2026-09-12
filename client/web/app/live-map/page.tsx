import { Navbar } from "@/components/marketing/Navbar";
import { LiveMapSection } from "@/components/marketing/LiveMapSection";
import { Footer } from "@/components/marketing/Footer";

export default function LiveMapPage() {
  return (
    <div className="flex min-h-full flex-col bg-neutral-50">
      <Navbar active="live-map" variant="light" />
      <main className="flex-1">
        <LiveMapSection />
      </main>
      <Footer />
    </div>
  );
}
