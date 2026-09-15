import Image from "next/image";

export function BrandBanner() {
  return (
    <section className="relative w-full overflow-hidden">
      <div className="relative aspect-[1412/401] w-full">
        <Image
          src="/images/brand-banner.png"
          alt="PRAVAH — Disaster-resilient logistics. Keep essential supplies moving when the road ahead changes."
          fill
          className="object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-neutral-950" />
      </div>
    </section>
  );
}