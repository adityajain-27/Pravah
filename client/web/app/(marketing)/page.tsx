import "./spatial.css";
import { Navbar } from "@/components/marketing/Navbar";
import { HeroSection, FeatureStrip } from "@/components/marketing/HeroSection";
import { Capabilities } from "@/components/marketing/spatial/Capabilities";
import { SpatialShowcase } from "@/components/marketing/SpatialShowcase";
import { NEMapSection } from "@/components/marketing/NEMapSection";
import { Story } from "@/components/marketing/spatial/Story";
import { ImpactSection } from "@/components/marketing/ImpactSection";
import { FieldApps } from "@/components/marketing/spatial/FieldApps";
import { BrandBanner } from "@/components/marketing/BrandBanner";
import { Footer } from "@/components/marketing/Footer";

/**
 * Balanced story: the web command platform (Capabilities, workflow pipeline)
 * and the field app (phone showcase, live map), then a short proof + download strip.
 */
export default function Home() {
  return (
    <div className="bg-terrain flex min-h-full flex-col overflow-x-clip">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeatureStrip />
        <div className="sp-root">
          <Capabilities />
        </div>
        <SpatialShowcase />
        <NEMapSection />
        <span id="how-it-works" />
        <div className="sp-root">
          <Story />
        </div>
        <span id="whats-inside" />
        <ImpactSection />
        <span id="mobile" />
        <div className="sp-root">
          <FieldApps />
        </div>
        <BrandBanner />
      </main>
      <Footer />
    </div>
  );
}