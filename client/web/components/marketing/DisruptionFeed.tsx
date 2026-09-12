import Image from "next/image";
import Link from "next/link";
import { FeedItem, statusStyles } from "@/data/disruptions";
import { IconArrowRight } from "./icons";

export function DisruptionFeed({
  items,
  variant = "compact",
}: {
  items: FeedItem[];
  variant?: "compact" | "full";
}) {
  const isFull = variant === "full";

  return (
    <div className="flex h-full flex-col rounded-[28px] bg-white p-4 shadow-lg shadow-neutral-200/60 ring-1 ring-neutral-100 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-neutral-900">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-500" />
          </span>
          LIVE DISRUPTION FEED
        </div>
        <Link
          href="/live-map"
          className="flex items-center gap-1 text-[12.5px] font-medium text-teal-600 hover:text-teal-700"
        >
          View all
          <IconArrowRight className="h-3 w-3" />
        </Link>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 overflow-hidden">
        {items.map((item) => {
          const s = statusStyles[item.status];
          return (
            <div
              key={item.id}
              className="flex items-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-neutral-50"
            >
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl sm:h-14 sm:w-14">
                <Image src={item.image} alt="" fill className="object-cover" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-[12.5px] font-semibold uppercase tracking-wide text-neutral-900">
                    {item.title}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.badge}`}
                  >
                    {s.label}
                  </span>
                </div>
                <p className="truncate text-[11.5px] text-neutral-500">
                  {item.location}
                </p>
                {isFull && (
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="truncate text-[11px] text-neutral-400">
                      {item.meta}
                    </p>
                    <span className="shrink-0 text-[10.5px] text-neutral-400">
                      {item.time}
                    </span>
                  </div>
                )}
                {isFull && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className={`h-full rounded-full ${s.dot}`}
                        style={{ width: `${item.confidence}%` }}
                      />
                    </div>
                    <span className="shrink-0 text-[10.5px] font-medium text-neutral-500">
                      {item.confidence}%
                    </span>
                  </div>
                )}
                {!isFull && (
                  <span className="text-[10.5px] text-neutral-400">
                    {item.time}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
