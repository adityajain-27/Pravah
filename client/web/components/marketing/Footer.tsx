import Link from "next/link";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "What's inside", href: "/#whats-inside" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Live map", href: "/live-map" },
      { label: "Mobile app", href: "/#mobile" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Impact", href: "/#impact" },
      { label: "Field partners", href: "/#" },
      { label: "Careers", href: "/#" },
      { label: "Contact", href: "/#" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "Documentation", href: "/#" },
      { label: "API status", href: "/#" },
      { label: "Support", href: "/#" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="bg-terrain border-t border-neutral-200">
      <div className="mx-auto max-w-[1440px] px-6 py-14 lg:px-12">
        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3 lg:grid-cols-5">
          <div className="col-span-2 sm:col-span-3 lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden>
                <path
                  d="M2 20c3-4 6-6 9-6s5.5 3 8.5 3 5-2.5 8.5-3"
                  stroke="#14B899"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                <path
                  d="M4 14c3-5 6.5-8 10-8s6 3.5 9 3.5 4.5-1.8 6-3.5"
                  stroke="#0B1F1B"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              </svg>
              <span className="text-[18px] font-bold text-neutral-900">
                PRAVAH
              </span>
            </div>
            <p className="mt-4 max-w-xs text-[13.5px] leading-relaxed text-neutral-500">
              Disaster-resilient logistics intelligence for the North East —
              real people, real data, real-time decisions.
            </p>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="text-[12.5px] font-semibold uppercase tracking-wide text-neutral-400">
                {col.title}
              </p>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link
                      href={l.href}
                      className="text-[13.5px] text-neutral-600 hover:text-teal-600"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-neutral-100 pt-6 text-[12.5px] text-neutral-400 sm:flex-row">
          <p>© {new Date().getFullYear()} PRAVAH. Built for the North East.</p>
          <div className="flex items-center gap-5">
            <Link href="/#" className="hover:text-neutral-600">
              Privacy
            </Link>
            <Link href="/#" className="hover:text-neutral-600">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
