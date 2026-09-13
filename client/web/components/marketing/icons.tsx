import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function IconTriangleAlert(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.5 21.5 20h-19L12 3.5Z" />
      <path d="M12 10v4" />
      <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconDroplets(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9.5 3.5c1.5 2.2 4 5.6 4 8a4 4 0 1 1-8 0c0-2.4 2.5-5.8 4-8Z" />
      <path d="M16.7 10.8c1 1.5 2.3 3.4 2.3 4.9a2.6 2.6 0 1 1-5.2 0c0-1.5 1.3-3.4 2.3-4.9Z" />
    </svg>
  );
}

export function IconRoute(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="5" r="2.2" />
      <path d="M8.2 19h6.3a3.5 3.5 0 0 0 3.5-3.5v-1A3.5 3.5 0 0 0 14.5 11h-5A3.5 3.5 0 0 1 6 7.5v-1" />
    </svg>
  );
}

export function IconFieldPerson(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="9.5" cy="6.5" r="2.5" />
      <path d="M4.5 19.5c.6-3.4 2.7-5.2 5-5.2s4.4 1.8 5 5.2" />
      <rect x="14" y="10" width="6.5" height="4.2" rx="0.6" />
      <path d="M15.2 14.2v2.3M19.3 14.2v2.3" />
    </svg>
  );
}

export function IconPackage(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 8.2 12 4l8.5 4.2v8.6L12 21l-8.5-4.2V8.2Z" />
      <path d="M3.7 8.4 12 12.5l8.3-4.1" />
      <path d="M12 12.5V21" />
      <path d="M7.7 6.1 16 10.3" />
    </svg>
  );
}

export function IconWifiOff(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 3l18 18" />
      <path d="M8.5 12.2a7.4 7.4 0 0 1 3.5-1" />
      <path d="M5.2 8.9a11.6 11.6 0 0 1 3.4-2" />
      <path d="M2 5.8A15.8 15.8 0 0 1 8 3" />
      <path d="M15.8 8.4a11.6 11.6 0 0 1 2.9 2" />
      <path d="M12.2 11.3a7.4 7.4 0 0 1 3.9 2" />
      <circle cx="12" cy="18.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconTruck(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M2.5 6.5h10v9h-10z" />
      <path d="M12.5 10h4l3 3v2.5h-7z" />
      <circle cx="6.2" cy="17.3" r="1.6" />
      <circle cx="16.3" cy="17.3" r="1.6" />
    </svg>
  );
}

export function IconMountain(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M2.5 19 9 8l3.2 5.2L15 9l6.5 10Z" />
    </svg>
  );
}

export function IconUsers(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="8.5" cy="8" r="2.7" />
      <path d="M3 19c.5-3.3 2.6-5 5.5-5s5 1.7 5.5 5" />
      <circle cx="16.3" cy="8.7" r="2.1" />
      <path d="M14.8 13.4c2.5.2 4 1.7 4.4 4.3" />
    </svg>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <svg {...base} fill="currentColor" stroke="none" {...props}>
      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
    </svg>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 12h16" />
      <path d="m13 5 7 7-7 7" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

export function IconMapPin(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 21.5S5 14.9 5 9.8a7 7 0 1 1 14 0c0 5.1-7 11.7-7 11.7Z" />
      <circle cx="12" cy="9.6" r="2.4" />
    </svg>
  );
}

export function IconLayers(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}

export function IconPlus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function IconMinus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconLocate(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      <circle cx="12" cy="12" r="5" />
    </svg>
  );
}

export function IconMaximize(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6" />
    </svg>
  );
}

export function IconCompass(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="m14.8 9.2-1.6 4.8-4.8 1.6 1.6-4.8 4.8-1.6Z" />
    </svg>
  );
}

export function IconCar(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 16v-2.5L6 9.5A2 2 0 0 1 7.9 8h8.2a2 2 0 0 1 1.9 1.5L19.5 13.5V16" />
      <path d="M4 16h16v2.2a.8.8 0 0 1-.8.8H16a.8.8 0 0 1-.8-.8V17H8.8v1.2a.8.8 0 0 1-.8.8H4.8a.8.8 0 0 1-.8-.8V16Z" />
      <circle cx="7.5" cy="16" r="1.3" />
      <circle cx="16.5" cy="16" r="1.3" />
    </svg>
  );
}

export function IconRadio(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <path d="M8.5 8.5a5 5 0 0 0 0 7" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M5.8 5.8a9 9 0 0 0 0 12.4" />
      <path d="M18.2 5.8a9 9 0 0 1 0 12.4" />
    </svg>
  );
}

export function IconClock(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </svg>
  );
}

export function IconGauge(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 15.5a8 8 0 1 1 16 0" />
      <path d="M12 15.5 15.5 10" />
      <circle cx="12" cy="15.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCloudRain(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M7 15.5a4 4 0 1 1 1-7.9 5 5 0 0 1 9.6 1.9A3.5 3.5 0 0 1 17 15.5H7Z" />
      <path d="M8.5 18.5 8 20M12 18.5l-.5 1.5M15.5 18.5l-.5 1.5" />
    </svg>
  );
}

export function IconFilePlus(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 3.5h8l4.5 4.5v12.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z" />
      <path d="M14 3.5V8h4.5" />
      <path d="M12 12v5M9.5 14.5h5" />
    </svg>
  );
}

export function IconShieldCheck(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3.2 19 6v6c0 4.6-3 7.9-7 9-4-1.1-7-4.4-7-9V6l7-2.8Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

export function IconLock(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="5" y="11" width="14" height="9" rx="2.4" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </svg>
  );
}

export function IconPhone(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4.5 4.2c.4-.7 1.1-1.1 1.9-1.1h2.1c.7 0 1.3.5 1.5 1.2l1 3.2c.2.6 0 1.3-.5 1.7L9 10.6c1.1 2.4 3 4.3 5.4 5.4l1.4-1.5c.4-.5 1.1-.7 1.7-.5l3.2 1c.7.2 1.2.8 1.2 1.5v2.1c0 .8-.4 1.5-1.1 1.9-.7.4-1.6.6-2.5.5-6.6-.8-11.9-6.1-12.7-12.7-.1-.9.1-1.8.5-2.5Z" />
    </svg>
  );
}

export function IconLoader2(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

export function IconLogOut(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

export function IconEye(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.6" />
    </svg>
  );
}

export function IconEyeOff(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.6A10.8 10.8 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a15 15 0 0 1-3.2 3.9M6.6 6.7C4 8.4 2.5 12 2.5 12s3.5 6.5 9.5 6.5c1.3 0 2.5-.3 3.6-.8" />
      <path d="M9.9 10.1a2.6 2.6 0 0 0 3.6 3.6" />
    </svg>
  );
}

export function IconBell(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 1.5 5.5H4.5S6 13 6 9Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
    </svg>
  );
}

export function IconFilter(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M3.5 5h17M6.5 12h11M10 19h4" />
    </svg>
  );
}

export function IconNavigation(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 2 4.5 20l7.5-4 7.5 4L12 2Z" />
    </svg>
  );
}

export function IconCamera(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 8.5c0-1 .8-1.8 1.8-1.8h1.6l.9-1.5c.2-.3.5-.5.9-.5h5.6c.4 0 .7.2.9.5l.9 1.5h1.6c1 0 1.8.8 1.8 1.8v9c0 1-.8 1.8-1.8 1.8H5.8c-1 0-1.8-.8-1.8-1.8v-9Z" />
      <circle cx="12" cy="13" r="3.4" />
    </svg>
  );
}

export function IconMinimize(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M8 3v3a2 2 0 0 1-2 2H3" />
      <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
      <path d="M3 16h3a2 2 0 0 1 2 2v3" />
      <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
    </svg>
  );
}
