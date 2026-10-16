import Image from "next/image";

/** Photo only. No baked-in text, so the closing image just sets the mood above the footer. */
export function BrandBanner() {
  return (
    <section className="relative w-full overflow-hidden" aria-hidden>
      <div className="relative aspect-[1412/401] w-full">
        <Image src="/images/brand-banner-clean.jpg" alt="" fill sizes="100vw" className="object-cover" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-neutral-950" />
      </div>
    </section>
  );
}