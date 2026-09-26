import { Navbar } from "@/components/marketing/Navbar";
import { HeroSection, FeatureStrip } from "@/components/marketing/HeroSection";
import { ChallengeSection } from "@/components/marketing/ChallengeSection";
import { AppDownloadSection } from "@/components/marketing/AppDownloadSection";
import { BrandBanner } from "@/components/marketing/BrandBanner";
import { Footer } from "@/components/marketing/Footer";

export default function Home() {
  return (
    <div className="bg-terrain flex min-h-full flex-col">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeatureStrip />
        <ChallengeSection />
        <AppDownloadSection />
        <BrandBanner />
      </main>
      <Footer />
    </div>
  );
}