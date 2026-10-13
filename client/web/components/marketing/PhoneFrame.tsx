import Image from "next/image";

/**
 * A device bezel around a real app screenshot. Pure markup, no state, so it
 * can sit inside any 3D transform. Screens are 600x1210 (status bar cropped);
 * the island overlays the top edge instead.
 */
export function PhoneFrame({
  src,
  alt,
  className = "",
  priority = false,
  glow = "rgba(45,212,191,0.35)",
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  glow?: string;
}) {
  return (
    <div
      className={`phone-bezel relative aspect-[600/1210] w-full rounded-[2.4rem] p-[6px] ${className}`}
      style={{ ["--glow" as string]: glow }}
    >
      <span aria-hidden className="absolute -left-[2px] top-[18%] h-8 w-[3px] rounded-l bg-white/25" />
      <span aria-hidden className="absolute -left-[2px] top-[28%] h-12 w-[3px] rounded-l bg-white/25" />
      <span aria-hidden className="absolute -right-[2px] top-[24%] h-16 w-[3px] rounded-r bg-white/25" />
      <div className="relative h-full w-full overflow-hidden rounded-[2rem] bg-black">
        <Image
          src={src}
          alt={alt}
          width={600}
          height={1210}
          priority={priority}
          sizes="(max-width: 768px) 60vw, 320px"
          className="h-full w-full object-cover"
        />
        <span aria-hidden className="absolute left-1/2 top-[1.6%] h-[2.3%] w-[26%] -translate-x-1/2 rounded-full bg-black shadow-[0_0_0_1px_rgba(255,255,255,0.06)]" />
        <span aria-hidden className="phone-sheen pointer-events-none absolute inset-0" />
      </div>
    </div>
  );
}
