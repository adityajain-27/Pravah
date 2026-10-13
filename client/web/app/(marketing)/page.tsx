import { Navbar } from "@/components/marketing/Navbar";
import { HeroSection, FeatureStrip } from "@/components/marketing/HeroSection";
import { ChallengeSection } from "@/components/marketing/ChallengeSection";
import { SpatialShowcase } from "@/components/marketing/SpatialShowcase";
import { NEMapSection } from "@/components/marketing/NEMapSection";
import { ScreenGallery } from "@/components/marketing/ScreenGallery";
import { HowItWorks } from "@/components/marketing/HowItWorks";
import { ImpactSection } from "@/components/marketing/ImpactSection";
import { AppDownloadSection } from "@/components/marketing/AppDownloadSection";
import { BrandBanner } from "@/components/marketing/BrandBanner";
import { Footer } from "@/components/marketing/Footer";

export default function Home() {
  return (
    <div className="bg-terrain flex min-h-full flex-col overflow-x-clip">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeatureStrip />
        <SpatialShowcase />
        <NEMapSection />
        <ChallengeSection />
        <HowItWorks />
        <ScreenGallery />
        <ImpactSection />
        <AppDownloadSection />
        <BrandBanner />
      </main>
      <Footer />
    </div>
  );
}
