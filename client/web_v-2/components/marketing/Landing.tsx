"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfidenceThread } from "@/components/ui/confidence-thread";
import { ErrorState } from "@/components/ui/error-state";
import { Panel } from "@/components/ui/panel";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusGlyph } from "@/components/ui/status-badge";
import { SEGMENT_STATUSES, SEGMENT_STATUS_META } from "@/components/ui/status-meta";
import { useFormat, useLocale, useT } from "@/lib/i18n";
import type { Role } from "@/lib/roles";
import { SmoothScroll } from "./SmoothScroll";
import { VIEW_H, VIEW_W, useNetworkWeave } from "./useNetworkWeave";

// Framer Motion and the SVG only load after first paint; the hero text above is plain server HTML.
const NetworkWeave = dynamic(() => import("./NetworkWeave"), { ssr: false });

const section = "mx-auto w-full max-w-6xl px-4 py-14 sm:px-8 sm:py-20";

function KeySwatch({ children }: { children: ReactNode }) {
  return (
    <svg width="40" height="14" viewBox="0 0 40 14" aria-hidden="true" focusable="false" className="shrink-0">
      {children}
    </svg>
  );
}

function HeroKey() {
  const t = useT("marketing");
  return (
    <section aria-labelledby="hero-key" className="flex flex-col gap-2">
      <h2 id="hero-key" className="font-ui text-sm font-semibold">
        {t("hero.keyTitle")}
      </h2>
      <ul className="flex flex-col gap-1.5 text-sm text-ink-2">
        <li className="flex items-center gap-2">
          <KeySwatch>
            <path d="M2 7h36" stroke="var(--ink-3)" strokeWidth="1.2" />
          </KeySwatch>
          <span className="min-w-0 break-words">{t("hero.keyRoad")}</span>
        </li>
        <li className="flex items-center gap-2">
          <KeySwatch>
            <path d="M2 7h36" stroke="var(--ink)" strokeWidth="3" />
            <path d="M2 7h36" stroke="var(--brand)" strokeWidth="1" strokeDasharray="1.5 6" />
          </KeySwatch>
          <span className="min-w-0 break-words">{t("hero.keyMajor")}</span>
        </li>
        <li className="flex items-center gap-2">
          <KeySwatch>
            <path d="M2 7h12M26 7h12" stroke="var(--ink)" strokeWidth="2" />
            <circle cx="20" cy="7" r="5" fill="none" stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="2.5 2" />
            <path d="M17 4l-3-3M23 10l3 3M23 4l3-3" stroke="var(--brand)" strokeWidth="1.3" strokeLinecap="round" />
          </KeySwatch>
          <span className="min-w-0 break-words">{t("hero.keyFray")}</span>
        </li>
      </ul>
    </section>
  );
}

function HeroFigure() {
  const t = useT("marketing");
  const tc = useT("common");
  const tm = useT("map");
  const f = useFormat();
  const { state, retry } = useNetworkWeave();
  const data = state.status === "ready" ? state.data : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Reserved box: same aspect ratio in every state, so nothing shifts when data arrives. */}
      <div
        className="relative mx-auto w-full max-w-xl overflow-hidden rounded-panel border border-line bg-surface"
        style={{ aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
      >
        <div aria-hidden="true" className="weave-rail absolute inset-x-0 top-0 z-10" />
        {state.status === "loading" ? (
          <div role="status" className="absolute inset-0">
            <Skeleton className="absolute inset-0 rounded-none" />
            <span className="sr-only">{t("hero.loading")}</span>
          </div>
        ) : null}
        {state.status === "error" ? (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <ErrorState
              kind="unavailable"
              title={t("hero.errorTitle")}
              body={t("hero.errorBody")}
              onRetry={retry}
              retryLabel={tc("actions.retry")}
            />
          </div>
        ) : null}
        {data ? (
          <div className="absolute inset-0 p-2">
            <NetworkWeave data={data} />
          </div>
        ) : null}
      </div>

      <div className="mx-auto grid w-full max-w-xl gap-4 sm:grid-cols-2">
        <HeroKey />
        <section aria-labelledby="hero-live" className="flex flex-col gap-2">
          <h2 id="hero-live" className="font-ui text-sm font-semibold">
            {t("hero.liveNow")}
          </h2>
          {/* min-height keeps the column from jumping while the feed loads */}
          <div aria-live="polite" className="min-h-24 text-sm text-ink-2">
            {data ? (
              <>
                {data.disruptionsOk && data.points.length === 0 ? <p>{t("hero.liveNowEmpty")}</p> : null}
                {!data.disruptionsOk ? <p>{t("hero.disruptionsUnavailable")}</p> : null}
                <ul className="flex flex-col gap-1">
                  {data.points.slice(0, 4).map((p) => (
                    <li key={p.id} className="break-words">
                      <span className="font-medium text-ink">{tm(`disruption.type.${p.disruption.type}`)}</span>
                      {", "}
                      {p.disruption.zone_name ?? t("hero.zoneUnknown")}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-ink-3">
                  {t("hero.caption", {
                    segments: f.number(data.segmentCount),
                    disruptions: f.number(data.disruptionsOk ? data.points.length : 0),
                  })}
                </p>
                {data.truncated ? (
                  <p className="mt-1 text-xs text-ink-3">{t("hero.truncated", { segments: f.number(data.segmentCount) })}</p>
                ) : null}
              </>
            ) : null}
          </div>
          <Link
            href="/live-map"
            className="w-fit rounded-control text-sm underline decoration-brand decoration-2 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t("hero.viewOnMap")}
          </Link>
        </section>
      </div>
    </div>
  );
}

function Hero() {
  const t = useT("marketing");
  return (
    <section aria-labelledby="hero-title" className="border-b border-line">
      <div className="mx-auto grid w-full max-w-6xl items-start gap-10 px-4 py-10 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-14">
        <div className="flex flex-col gap-6 lg:pt-8">
          <h1 id="hero-title" className="text-balance text-4xl font-semibold leading-tight sm:text-5xl sm:leading-[1.1]">
            {t("hero.title")}
          </h1>
          <p className="max-w-prose text-lg text-ink-2">{t("hero.lead")}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/live-map">{t("hero.ctaMap")}</Link>
            </Button>
            <Button asChild size="lg" variant="secondary">
              <Link href="/login">{t("hero.ctaSignIn")}</Link>
            </Button>
          </div>
        </div>
        <HeroFigure />
      </div>
    </section>
  );
}

function What() {
  const t = useT("marketing");
  const steps = ["a", "b", "c"] as const;
  return (
    <section aria-labelledby="what-title" className={section}>
      <h2 id="what-title" className="mb-10 text-3xl">
        {t("what.title")}
      </h2>
      <ol className="flex max-w-3xl flex-col">
        {steps.map((s, i) => (
          <li key={s} className="relative flex gap-5 pb-10 last:pb-0">
            {i < steps.length - 1 ? (
              <span aria-hidden="true" className="absolute start-[1.1rem] top-10 bottom-0 w-0.5 bg-line-strong" />
            ) : null}
            <span
              aria-hidden="true"
              className="relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper font-display text-base font-semibold"
            >
              {i + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-1.5 pt-1">
              <h3 className="text-xl">{t(`what.${s}Title`)}</h3>
              <p className="max-w-prose text-ink-2">{t(`what.${s}Body`)}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Trust() {
  const t = useT("marketing");
  const { locale } = useLocale();
  // Illustrative values only, labelled as sample data in the UI.
  const factors = [
    { key: "authority", label: t("trust.authority"), weight: 0.4, contribution: 0.9, note: t("trust.authorityNote") },
    { key: "reliability", label: t("trust.reliability"), weight: 0.3, contribution: 0.7, note: t("trust.reliabilityNote") },
    { key: "recency", label: t("trust.recency"), weight: 0.3, contribution: 0.55, note: t("trust.recencyNote") },
  ];
  return (
    <section aria-labelledby="trust-title" className="border-y border-line bg-sunken">
      <div className={`${section} grid items-center gap-10 lg:grid-cols-2 lg:gap-16`}>
        <div className="flex flex-col gap-4">
          <h2 id="trust-title" className="text-3xl">
            {t("trust.title")}
          </h2>
          <p className="max-w-prose text-ink-2">{t("trust.body1")}</p>
          <p className="max-w-prose text-ink-2">{t("trust.body2")}</p>
        </div>
        <Panel rail aria-labelledby="trust-sample" className="max-w-lg">
          <div className="flex flex-col gap-4 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 id="trust-sample" className="text-base">
                {t("trust.sampleTitle")}
              </h3>
              <Badge variant="outline">{t("trust.sampleBadge")}</Badge>
            </div>
            <ConfidenceThread
              value={0.72}
              label={t("trust.confidence")}
              factors={factors}
              factorsLabel={t("trust.factors")}
              weightLabel={t("trust.weight")}
              locale={locale}
            />
            <p className="text-xs text-ink-3">{t("trust.sampleNote")}</p>
          </div>
        </Panel>
      </div>
    </section>
  );
}

function StatusLegend() {
  const t = useT("marketing");
  const tc = useT("common");
  return (
    <section aria-labelledby="status-title" className={section}>
      <div className="mb-8 flex max-w-2xl flex-col gap-3">
        <h2 id="status-title" className="text-3xl">
          {t("status.title")}
        </h2>
        <p className="text-ink-2">{t("status.intro")}</p>
      </div>
      <dl className="max-w-3xl border-t border-line">
        {SEGMENT_STATUSES.map((s) => {
          const m = SEGMENT_STATUS_META[s];
          return (
            <div key={s} className="grid gap-2 border-b border-line py-4 sm:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] sm:items-center sm:gap-6">
              <dt className="flex items-center gap-3 font-medium">
                <svg width="88" height="16" viewBox="0 0 88 16" aria-hidden="true" focusable="false" className="shrink-0">
                  <line x1="3" y1="8" x2="85" y2="8" stroke="var(--paper)" strokeWidth={m.weight + 3} strokeLinecap="round" />
                  <line x1="3" y1="8" x2="85" y2="8" stroke={`var(${m.cssVar})`} strokeWidth={m.weight} strokeDasharray={m.dash} />
                  {m.ticks
                    ? [12, 26, 40, 54, 68, 80].map((x) => (
                        <line key={x} x1={x} y1="2" x2={x} y2="14" stroke={`var(${m.cssVar})`} strokeWidth="2" />
                      ))
                    : null}
                </svg>
                <span className="flex items-center gap-2" style={{ color: `var(${m.cssVar})` }}>
                  <StatusGlyph status={s} size={18} />
                  <span className="text-ink">{tc(`segmentStatus.${s}`)}</span>
                </span>
              </dt>
              <dd className="text-ink-2">{t(`status.${s}`)}</dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

const AUDIENCE: Role[] = ["citizen", "driver", "logistician", "state_officer", "district_officer", "pwd_engineer", "admin"];

function Audience() {
  const t = useT("marketing");
  const tc = useT("common");
  return (
    <section aria-labelledby="roles-title" className="border-t border-line">
      <div className={section}>
        <h2 id="roles-title" className="mb-8 text-3xl">
          {t("roles.title")}
        </h2>
        <dl className="grid gap-x-12 md:grid-cols-2">
          {AUDIENCE.map((r) => (
            <div key={r} className="flex flex-col gap-1 border-t border-line py-4">
              <dt className="font-display text-lg font-semibold">{tc(`roles.${r}`)}</dt>
              <dd className="text-ink-2">{t(`roles.${r}`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function SignInNote() {
  const t = useT("marketing");
  return (
    <section aria-labelledby="signin-title" className="border-t border-line bg-sunken">
      <div className={`${section} flex flex-col gap-6 md:flex-row md:items-center md:justify-between`}>
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="signin-title" className="text-2xl">
            {t("signin.title")}
          </h2>
          <p className="text-ink-2">{t("signin.body")}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href="/login">{t("signin.ctaSignIn")}</Link>
          </Button>
          <Button asChild size="lg" variant="secondary">
            <Link href="/live-map">{t("signin.ctaMap")}</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  return (
    <>
      <SmoothScroll />
      <Hero />
      <What />
      <Trust />
      <StatusLegend />
      <Audience />
      <SignInNote />
    </>
  );
}
