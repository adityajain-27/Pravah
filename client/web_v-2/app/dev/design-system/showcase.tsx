"use client";

import { useState, type ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Add01Icon, Search01Icon } from "@hugeicons/core-free-icons";

import { Badge, SeverityBadge, ALERT_SEVERITIES } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfidenceThread, type ConfidenceFactor } from "@/components/ui/confidence-thread";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, DialogClose,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuShortcut,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState, type ErrorKind } from "@/components/ui/error-state";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { KpiTile } from "@/components/ui/kpi-tile";
import { AlertAnnouncer, useAnnounce } from "@/components/ui/live-region";
import { OfflineBanner, useOnline } from "@/components/ui/offline-banner";
import { Panel, PanelBody, PanelHeader } from "@/components/ui/panel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { RiskScale } from "@/components/ui/risk-scale";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger, SheetClose,
} from "@/components/ui/sheet";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StatusBadge, StatusGlyph } from "@/components/ui/status-badge";
import { SEGMENT_STATUSES, SEGMENT_STATUS_META, type SegmentStatus } from "@/components/ui/status-meta";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Textarea } from "@/components/ui/textarea";
import { toast, Toaster, type ToastTone } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Label } from "@/components/ui/label";

const SECTIONS = [
  ["foundations", "Foundations"],
  ["buttons", "Buttons"],
  ["forms", "Form controls"],
  ["overlays", "Overlays"],
  ["status", "Status"],
  ["confidence", "Confidence and risk"],
  ["kpi-panel", "KPI and Panel"],
  ["table", "Table"],
  ["states", "States"],
  ["misc", "Spinner, Kbd, Separator"],
] as const;

const STATUS_LABEL: Record<SegmentStatus, string> = {
  open: "Open",
  soft_avoid: "Soft avoid",
  heavy_avoid: "Heavy avoid",
  impassable: "Impassable",
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`${id}-h`} className="scroll-mt-20 border-t border-line pt-8">
      <h2 id={id} className="mb-6 text-2xl">
        <span id={`${id}-h`}>{title}</span>
      </h2>
      <div className="flex flex-col gap-8">{children}</div>
    </section>
  );
}

function Sub({ title, sample, children }: { title: string; sample?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex flex-wrap items-center gap-2 text-lg">
        {title}
        {sample ? <Badge variant="outline">Sample data</Badge> : null}
      </h3>
      {children}
    </div>
  );
}

function Swatch({ name, className }: { name: string; className: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className={`h-14 rounded-control border border-line ${className}`} />
      <span className="text-2xs text-ink-2">{name}</span>
    </div>
  );
}

function TintPair({ name, className }: { name: string; className: string }) {
  return (
    <div className={`flex h-14 items-center justify-center rounded-control border border-line text-xs font-medium ${className}`}>
      {name}
    </div>
  );
}

const TYPE_SCALE = [
  ["text-2xs", "2xs"], ["text-xs", "xs"], ["text-sm", "sm"], ["text-base", "base"], ["text-lg", "lg"],
  ["text-xl", "xl"], ["text-2xl", "2xl"], ["text-3xl", "3xl"], ["text-4xl", "4xl"], ["text-5xl", "5xl"],
] as const;

function Foundations() {
  const [replay, setReplay] = useState(0);
  return (
    <Section id="foundations" title="Foundations">
      <Sub title="Surfaces and ink">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          <Swatch name="paper" className="bg-paper" />
          <Swatch name="surface" className="bg-surface" />
          <Swatch name="sunken" className="bg-sunken" />
          <Swatch name="ink" className="bg-ink" />
          <Swatch name="ink-2" className="bg-ink-2" />
          <Swatch name="ink-3" className="bg-ink-3" />
          <Swatch name="line" className="bg-line" />
          <Swatch name="line-strong" className="bg-line-strong" />
          <Swatch name="focus" className="bg-focus" />
        </div>
      </Sub>
      <Sub title="Identity">
        <div className="grid grid-cols-3 gap-3 sm:max-w-md">
          <Swatch name="brand (identity only)" className="bg-brand" />
          <Swatch name="gold" className="bg-gold" />
          <Swatch name="moss" className="bg-moss" />
        </div>
      </Sub>
      <Sub title="Severity tint and fg pairs">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <TintPair name="open" className="bg-sev-open-bg text-sev-open-fg" />
          <TintPair name="soft" className="bg-sev-soft-bg text-sev-soft-fg" />
          <TintPair name="heavy" className="bg-sev-heavy-bg text-sev-heavy-fg" />
          <TintPair name="block" className="bg-sev-block-bg text-sev-block-fg" />
          <Swatch name="sev-open" className="bg-sev-open" />
          <Swatch name="sev-soft" className="bg-sev-soft" />
          <Swatch name="sev-heavy" className="bg-sev-heavy" />
          <Swatch name="sev-block" className="bg-sev-block" />
        </div>
      </Sub>
      <Sub title="Heat 0 to 4">
        <div className="grid grid-cols-5 gap-3 sm:max-w-lg">
          <Swatch name="heat-0" className="bg-heat-0" />
          <Swatch name="heat-1" className="bg-heat-1" />
          <Swatch name="heat-2" className="bg-heat-2" />
          <Swatch name="heat-3" className="bg-heat-3" />
          <Swatch name="heat-4" className="bg-heat-4" />
        </div>
      </Sub>
      <Sub title="Type scale and script coverage">
        <div className="flex flex-col divide-y divide-line rounded-panel border border-line bg-surface">
          {TYPE_SCALE.map(([cls, name]) => (
            <div key={name} className="grid gap-x-4 gap-y-1 p-3 md:grid-cols-[3rem_1fr_1fr_1fr] md:items-baseline">
              <span className="text-2xs text-ink-3">{name}</span>
              <span lang="en" className={cls}>Road blocked ahead</span>
              <span lang="hi" className={cls}>सड़क अवरुद्ध है</span>
              <span lang="as" className={cls}>পথ অৱৰুদ্ধ হৈছে — ৰ ৱ</span>
            </div>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div lang="en">
            <h3 className="text-xl">Display heading (serif)</h3>
            <p className="text-sm text-ink-2">Body UI text 0123456789 tabular</p>
          </div>
          <div lang="hi">
            <h3 className="text-xl">सड़क अवरुद्ध है</h3>
            <p className="text-sm text-ink-2">कृपया वैकल्पिक मार्ग चुनें। क्षेत्र में भारी बारिश।</p>
          </div>
          <div lang="as">
            <h3 className="text-xl">পথ অৱৰুদ্ধ হৈছে — ৰ ৱ</h3>
            <p className="text-sm text-ink-2">অনুগ্ৰহ কৰি বিকল্প পথ বাছনি কৰক। ক্ষ ত্ৰ গ্ৰ</p>
          </div>
        </div>
      </Sub>
      <Sub title="Radii (chip, control, panel, sheet)">
        <div className="flex flex-wrap gap-4">
          {[["rounded-chip", "chip 2px"], ["rounded-control", "control 4px"], ["rounded-panel", "panel 8px"], ["rounded-sheet", "sheet 14px"]].map(([c, n]) => (
            <div key={n} className="flex flex-col items-center gap-1">
              <div className={`size-16 border border-line-strong bg-surface ${c}`} />
              <span className="text-2xs text-ink-2">{n}</span>
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="Elevation">
        <div className="flex flex-wrap gap-6 rounded-panel bg-paper p-4">
          <div className="flex h-20 w-40 items-center justify-center rounded-panel border border-line bg-surface text-xs shadow-float">shadow-float</div>
          <div className="flex h-20 w-40 items-center justify-center rounded-panel border border-line bg-surface text-xs shadow-pop">shadow-pop</div>
        </div>
      </Sub>
      <Sub title="Motion: animate-thread-in">
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="secondary" size="sm" onClick={() => setReplay((n) => n + 1)}>Replay</Button>
          <div key={replay} className="animate-thread-in h-3 w-64 rounded-chip bg-ink" />
        </div>
      </Sub>
      <Sub title="Weave patterns and rails">
        <div className="grid gap-3 sm:grid-cols-4">
          {(["plain", "twill", "diamond", "cross"] as const).map((w) => (
            <div key={w} className="flex flex-col gap-1">
              <div className={`weave-${w} h-16 rounded-control border border-line text-ink`} />
              <span className="text-2xs text-ink-2">weave-{w}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-2xs text-ink-2">weave-rail</span>
          <div className="weave-rail w-full" />
          <span className="text-2xs text-ink-2">weave-rail-v</span>
          <div className="weave-rail-v h-20" />
        </div>
      </Sub>
    </Section>
  );
}

function Buttons() {
  const variants = ["primary", "secondary", "ghost", "danger", "link"] as const;
  const sizes = ["sm", "md", "lg"] as const;
  return (
    <Section id="buttons" title="Buttons">
      {variants.map((v) => (
        <Sub key={v} title={v}>
          <div className="grid gap-3 sm:grid-cols-[repeat(3,max-content)] sm:gap-x-6">
            {sizes.map((s) => (
              <div key={s} className="flex flex-wrap items-center gap-2">
                <Button variant={v} size={s}>Default {s}</Button>
                <Button variant={v} size={s} disabled>Disabled</Button>
                <Button variant={v} size={s} loading>Loading</Button>
                <Button variant={v} size={s} iconOnly aria-label={`Add (${v} ${s})`}>
                  <HugeiconsIcon icon={Add01Icon} size={18} aria-hidden="true" />
                </Button>
                <Button variant={v} size={s} iconOnly disabled aria-label={`Add disabled (${v} ${s})`}>
                  <HugeiconsIcon icon={Add01Icon} size={18} aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        </Sub>
      ))}
      <Sub title="asChild and long label wrapping">
        <div className="flex flex-wrap items-start gap-3">
          <Button asChild variant="secondary"><a href="#buttons">As anchor</a></Button>
          <Button variant="secondary" className="max-w-40">A very long button label that must wrap instead of overflowing</Button>
          <Button variant="secondary"><HugeiconsIcon icon={Search01Icon} size={16} aria-hidden="true" />With leading icon</Button>
        </div>
      </Sub>
    </Section>
  );
}

function Forms() {
  const [checked, setChecked] = useState<boolean | "indeterminate">("indeterminate");
  return (
    <Section id="forms" title="Form controls">
      <div className="grid gap-6 md:grid-cols-2">
        <Field label="Default with hint" hint="Hint text sits under the control.">
          <Input placeholder="Placeholder" />
        </Field>
        <Field label="Required" required requiredIndicator="*">
          <Input defaultValue="Value" />
        </Field>
        <Field label="With error" error="This value is not valid." hint="Also has a hint.">
          <Input defaultValue="bad value" />
        </Field>
        <Field label="Disabled" disabled hint="Disabled via Field">
          <Input defaultValue="Cannot edit" />
        </Field>
        <Field label="Input size sm"><Input size="sm" placeholder="sm" /></Field>
        <Field label="Input size lg"><Input size="lg" placeholder="lg" /></Field>
        <Field label="Textarea" hint="Resizable">
          <Textarea placeholder="Notes" />
        </Field>
        <Field label="Textarea with error" error="Too short.">
          <Textarea defaultValue="x" />
        </Field>
        <Field label="Select" hint="Radix select">
          <Select>
            <SelectTrigger><SelectValue placeholder="Choose status" /></SelectTrigger>
            <SelectContent>
              {SEGMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Select with error" error="Pick one.">
          <Select>
            <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
            <SelectContent><SelectItem value="a">Option A</SelectItem></SelectContent>
          </Select>
        </Field>
        <Field label="Select disabled" disabled>
          <Select>
            <SelectTrigger><SelectValue placeholder="Disabled" /></SelectTrigger>
            <SelectContent><SelectItem value="a">Option A</SelectItem></SelectContent>
          </Select>
        </Field>
      </div>
      <Separator />
      <div className="grid gap-6 md:grid-cols-3">
        <Sub title="Checkbox">
          <Field orientation="horizontal" label="Unchecked"><Checkbox /></Field>
          <Field orientation="horizontal" label="Checked"><Checkbox defaultChecked /></Field>
          <Field orientation="horizontal" label="Indeterminate (controlled)">
            <Checkbox checked={checked} onCheckedChange={setChecked} />
          </Field>
          <Field orientation="horizontal" label="Disabled" disabled><Checkbox /></Field>
          <Field orientation="horizontal" label="Error" error="Required"><Checkbox /></Field>
        </Sub>
        <Sub title="RadioGroup">
          <Field label="Vertical group" hint="Radio items use plain Label">
            <RadioGroup defaultValue="b" aria-label="Sample radio group">
              {["a", "b", "c"].map((v) => (
                <div key={v} className="flex items-center gap-2">
                  <RadioGroupItem id={`rg-${v}`} value={v} />
                  <Label htmlFor={`rg-${v}`}>Option {v.toUpperCase()}</Label>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <RadioGroupItem id="rg-d" value="d" disabled />
                <Label htmlFor="rg-d">Option D (disabled)</Label>
              </div>
            </RadioGroup>
          </Field>
        </Sub>
        <Sub title="Switch">
          <Field orientation="horizontal" label="Off"><Switch /></Field>
          <Field orientation="horizontal" label="On"><Switch defaultChecked /></Field>
          <Field orientation="horizontal" label="Disabled" disabled><Switch /></Field>
          <Field orientation="horizontal" label="Disabled on" disabled><Switch defaultChecked /></Field>
        </Sub>
      </div>
    </Section>
  );
}

const TONES: { tone: ToastTone; toneLabel: string }[] = [
  { tone: "info", toneLabel: "Info" },
  { tone: "success", toneLabel: "Success" },
  { tone: "warn", toneLabel: "Warning" },
  { tone: "danger", toneLabel: "Error" },
];

function Overlays() {
  const announce = useAnnounce();
  const [cb, setCb] = useState(true);
  const [radio, setRadio] = useState("one");
  return (
    <Section id="overlays" title="Overlays">
      <Sub title="Dialog">
        <div>
          <Dialog>
            <DialogTrigger asChild><Button variant="secondary">Open dialog</Button></DialogTrigger>
            <DialogContent closeLabel="Close dialog">
              <DialogHeader>
                <DialogTitle>Confirm disruption</DialogTitle>
                <DialogDescription>Sample dialog body to check the weave rail, padding and close button.</DialogDescription>
              </DialogHeader>
              <Field label="Reason"><Input placeholder="Landslide near km 42" /></Field>
              <DialogFooter>
                <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
                <DialogClose asChild><Button>Confirm</Button></DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </Sub>
      <Sub title="Sheet">
        <div className="flex flex-wrap gap-3">
          {(["right", "left", "bottom"] as const).map((side) => (
            <Sheet key={side}>
              <SheetTrigger asChild><Button variant="secondary">Sheet {side}</Button></SheetTrigger>
              <SheetContent side={side} closeLabel="Close sheet">
                <SheetHeader>
                  <SheetTitle>Sheet from {side}</SheetTitle>
                  <SheetDescription>Sample content for the {side} sheet.</SheetDescription>
                </SheetHeader>
                <SkeletonText lines={4} />
                <SheetFooter>
                  <SheetClose asChild><Button variant="ghost">Close</Button></SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          ))}
        </div>
      </Sub>
      <Sub title="Popover, Tooltip, DropdownMenu">
        <div className="flex flex-wrap items-center gap-3">
          <Popover>
            <PopoverTrigger asChild><Button variant="secondary">Open popover</Button></PopoverTrigger>
            <PopoverContent>
              <p className="font-medium">Popover title</p>
              <p className="text-ink-2">Sample popover content with a brand top edge.</p>
            </PopoverContent>
          </Popover>
          <Tooltip>
            <TooltipTrigger asChild><Button variant="secondary">Hover or focus me</Button></TooltipTrigger>
            <TooltipContent>Tooltip text</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" iconOnly aria-label="Search">
                <HugeiconsIcon icon={Search01Icon} size={18} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Search (icon-only)</TooltipContent>
          </Tooltip>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="secondary">Open menu</Button></DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem>Edit<DropdownMenuShortcut>E</DropdownMenuShortcut></DropdownMenuItem>
              <DropdownMenuItem disabled>Disabled item</DropdownMenuItem>
              <DropdownMenuItem variant="danger">Delete</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem checked={cb} onCheckedChange={setCb}>Show closed</DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={radio} onValueChange={setRadio}>
                <DropdownMenuRadioItem value="one">Radio one</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="two">Radio two</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>More</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuItem>Sub item</DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Sub>
      <Sub title="Tabs">
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">Overview</TabsTrigger>
            <TabsTrigger value="b">Segments</TabsTrigger>
            <TabsTrigger value="c" disabled>Disabled</TabsTrigger>
          </TabsList>
          <TabsContent value="a" className="text-sm text-ink-2">Overview tab content.</TabsContent>
          <TabsContent value="b" className="text-sm text-ink-2">Segments tab content.</TabsContent>
        </Tabs>
      </Sub>
      <Sub title="Toast (one per tone)">
        <div className="flex flex-wrap gap-3">
          {TONES.map(({ tone, toneLabel }) => (
            <Button
              key={tone}
              variant="secondary"
              onClick={() =>
                toast({
                  tone,
                  toneLabel,
                  title: `${toneLabel} toast`,
                  description: "Sample description that may wrap onto a second line to check layout.",
                  action: tone === "danger" ? { label: "Retry", onClick: () => undefined } : undefined,
                })
              }
            >
              Toast {tone}
            </Button>
          ))}
        </div>
      </Sub>
      <Sub title="LiveRegion / announce">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={() => announce("Sample polite announcement", "polite")}>Announce polite</Button>
          <Button variant="secondary" onClick={() => announce("Sample assertive announcement", "assertive")}>Announce assertive</Button>
          <span className="text-xs text-ink-3">Visually hidden; verify with a screen reader or the accessibility tree.</span>
        </div>
      </Sub>
    </Section>
  );
}

function DashPreview({ status }: { status: SegmentStatus }) {
  const m = SEGMENT_STATUS_META[status];
  return (
    <svg width="220" height="28" viewBox="0 0 220 28" role="img" aria-label={`${STATUS_LABEL[status]} line preview`}>
      <line
        x1="6" y1="14" x2="214" y2="14"
        stroke={`var(${m.cssVar})`}
        strokeWidth={m.weight}
        strokeDasharray={m.dash}
        strokeLinecap="butt"
      />
      {m.ticks
        ? Array.from({ length: 14 }, (_, i) => {
            const x = 14 + i * 15;
            return <line key={i} x1={x} y1="6" x2={x} y2="22" stroke={`var(${m.cssVar})`} strokeWidth="2" />;
          })
        : null}
    </svg>
  );
}

function StatusBlock() {
  return (
    <div className="flex flex-col gap-4 bg-paper p-4 text-ink">
      <div className="flex flex-wrap gap-3">
        {SEGMENT_STATUSES.map((s) => <StatusBadge key={s} status={s} label={STATUS_LABEL[s]} size="sm" />)}
      </div>
      <div className="flex flex-wrap gap-3">
        {SEGMENT_STATUSES.map((s) => <StatusBadge key={s} status={s} label={STATUS_LABEL[s]} size="md" />)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {SEGMENT_STATUSES.map((s) => (
          <span key={s} className={`inline-flex rounded-control p-2 ${SEGMENT_STATUS_META[s].className}`}>
            <StatusGlyph status={s} size={20} />
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {ALERT_SEVERITIES.map((s) => <SeverityBadge key={s} severity={s} label={s} />)}
      </div>
      <div className="flex flex-col gap-1">
        {SEGMENT_STATUSES.map((s) => (
          <div key={s} className="flex items-center gap-3 text-xs">
            <DashPreview status={s} />
            <span className="text-ink-2">{STATUS_LABEL[s]}: dash {SEGMENT_STATUS_META[s].dash ?? "solid"}, weight {SEGMENT_STATUS_META[s].weight}{SEGMENT_STATUS_META[s].ticks ? ", ticks" : ""}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusSection() {
  return (
    <Section id="status" title="Status">
      <Sub title="Badge variants">
        <div className="flex flex-wrap gap-2">
          {(["neutral", "outline", "info", "success", "warn", "danger"] as const).map((v) => (
            <Badge key={v} variant={v}>{v}</Badge>
          ))}
          <Badge icon={<StatusGlyph status="open" />}>With icon</Badge>
        </div>
      </Sub>
      <Sub title="Segment status, severity, dash preview: light and forced dark" sample>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-hidden rounded-panel border border-line">
            <p className="bg-sunken px-3 py-1 text-xs text-ink-2">Light (Sample data)</p>
            <StatusBlock />
          </div>
          <div className="dark overflow-hidden rounded-panel border border-line">
            <p className="bg-sunken px-3 py-1 text-xs text-ink-2">Forced dark (Sample data)</p>
            <StatusBlock />
          </div>
        </div>
      </Sub>
    </Section>
  );
}

const FACTORS: ConfidenceFactor[] = [
  { key: "reports", label: "Field reports", weight: 0.5, contribution: 0.8, note: "3 independent reporters" },
  { key: "sensor", label: "Sensor data", weight: 0.3, contribution: 0.45 },
  { key: "age", label: "Report freshness", weight: 0.2, contribution: 0.2, note: "Oldest report 4h ago" },
];

function ConfidenceSection() {
  return (
    <Section id="confidence" title="Confidence and risk">
      <Sub title="ConfidenceThread" sample>
        <div className="grid gap-6 md:grid-cols-3">
          {([["Low", 0.18], ["Mid", 0.55], ["High", 0.92]] as const).map(([n, v]) => (
            <div key={n} className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-3">
              <p className="text-xs text-ink-3">Sample data: {n}</p>
              <ConfidenceThread value={v} label="Confidence" />
              <ConfidenceThread value={v} label="Confidence" factors={FACTORS} factorsLabel="Breakdown" weightLabel="weight" />
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="RiskScale">
        <div className="max-w-sm"><RiskScale lowLabel="Low risk" highLabel="High risk" label="Risk scale" /></div>
      </Sub>
    </Section>
  );
}

function KpiPanel() {
  return (
    <Section id="kpi-panel" title="KPI and Panel">
      <Sub title="KpiTile" sample>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiTile label="Active convoys (Sample data)" value="128" />
          <KpiTile label="Blocked segments (Sample data)" value="7" delta="+2 vs last hour" deltaDirection="up" />
          <KpiTile label="Avg delay (Sample data)" value="14 min" delta="-3 min vs last hour" deltaDirection="down" />
          <KpiTile label="Loading" value="-" loading />
        </div>
      </Sub>
      <Sub title="Panel">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel density="compact" className="h-44" header={<PanelHeader><h3 className="text-base">Compact</h3></PanelHeader>}>
            <PanelBody>Compact density body. Sample data.</PanelBody>
          </Panel>
          <Panel density="comfortable" className="h-44" header={<PanelHeader><h3 className="text-base">Comfortable</h3></PanelHeader>}>
            <PanelBody>Comfortable density body. Sample data.</PanelBody>
          </Panel>
          <Panel rail className="h-44" header={<PanelHeader><h3 className="text-base">With rail</h3></PanelHeader>}>
            <PanelBody>
              Scrolling body (overscroll-contain). Sample data. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam.
            </PanelBody>
          </Panel>
        </div>
      </Sub>
    </Section>
  );
}

const ROWS: { seg: string; status: SegmentStatus; delay: number }[] = [
  { seg: "NH-27 km 112-118", status: "open", delay: 2 },
  { seg: "NH-27 km 118-124", status: "soft_avoid", delay: 11 },
  { seg: "NH-37 km 40-46", status: "heavy_avoid", delay: 34 },
  { seg: "SH-2 km 8-12", status: "impassable", delay: 0 },
];

function TableSection() {
  const [sel, setSel] = useState(1);
  return (
    <Section id="table" title="Table">
      <Sub title="Dense table with selected row" sample>
        <Table density="compact" aria-label="Sample segments">
          <TableHeader>
            <TableRow>
              <TableHead>Segment (Sample data)</TableHead>
              <TableHead>Status</TableHead>
              <TableHead numeric>Delay (min)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ROWS.map((r, i) => (
              <TableRow key={r.seg} selected={i === sel}>
                <TableCell>
                  <button type="button" className="text-start underline-offset-2 hover:underline" onClick={() => setSel(i)}>{r.seg}</button>
                </TableCell>
                <TableCell><StatusBadge status={r.status} label={STATUS_LABEL[r.status]} size="sm" /></TableCell>
                <TableCell numeric>{r.delay}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Sub>
      <Sub title="Comfortable density" sample>
        <Table density="comfortable" aria-label="Sample segments comfortable">
          <TableHeader>
            <TableRow><TableHead>Segment (Sample data)</TableHead><TableHead numeric>Delay (min)</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {ROWS.slice(0, 2).map((r) => (
              <TableRow key={r.seg}><TableCell>{r.seg}</TableCell><TableCell numeric>{r.delay}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      </Sub>
    </Section>
  );
}

const ERROR_KINDS: ErrorKind[] = ["generic", "forbidden", "rate_limited", "unavailable", "no_safe_route", "session_expired"];

function OfflinePreview() {
  const online = useOnline();
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-2">
        OfflineBanner renders null while navigator.onLine is true. Current state: <strong>{online ? "online (banner hidden)" : "offline (banner shown below)"}</strong>.
        Toggle offline in devtools Network to see the live one. Static look-alike below uses the same classes (not the component).
      </p>
      <OfflineBanner message="You are offline" lastSynced="Last synced 2 min ago" />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-b border-line-strong bg-ink px-3 py-1.5 text-sm text-on-ink">
        <span className="font-medium">You are offline</span>
        <span className="opacity-80">Last synced 2 min ago (static preview)</span>
      </div>
    </div>
  );
}

function StatesSection() {
  return (
    <Section id="states" title="States">
      <Sub title="Skeleton and SkeletonText">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
          <SkeletonText lines={4} />
        </div>
      </Sub>
      <Sub title="EmptyState">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-panel border border-line bg-surface">
            <EmptyState title="No shipments yet" body="Create a shipment to see it here." />
          </div>
          <div className="rounded-panel border border-line bg-surface">
            <EmptyState title="Nothing found" body="Try a different search." action={<Button variant="secondary" size="sm">Clear filters</Button>} />
          </div>
        </div>
      </Sub>
      <Sub title="ErrorState (every kind; retry shown only for retryable kinds)">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {ERROR_KINDS.map((kind) => (
            <div key={kind} className="rounded-panel border border-line bg-surface">
              <ErrorState
                kind={kind}
                title={`Error: ${kind}`}
                body="Sample error body text."
                onRetry={() => undefined}
                retryLabel="Retry"
                action={kind === "session_expired" ? <Button size="sm">Sign in</Button> : undefined}
              />
            </div>
          ))}
        </div>
      </Sub>
      <Sub title="OfflineBanner">
        <OfflinePreview />
      </Sub>
    </Section>
  );
}

function Misc() {
  return (
    <Section id="misc" title="Spinner, Kbd, Separator">
      <Sub title="Spinner">
        <div className="flex items-center gap-4">
          <Spinner label="Loading small" size={12} />
          <Spinner label="Loading" />
          <Spinner label="Loading large" size={32} />
        </div>
      </Sub>
      <Sub title="Kbd">
        <p className="text-sm">Press <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> or <Kbd>Esc</Kbd></p>
      </Sub>
      <Sub title="Separator">
        <div className="flex flex-col gap-3">
          <Separator />
          <Separator woven />
          <div className="flex h-10 items-center gap-3">
            <span>Left</span><Separator orientation="vertical" /><span>Mid</span><Separator orientation="vertical" woven /><span>Right</span>
          </div>
        </div>
      </Sub>
    </Section>
  );
}

export function Showcase() {
  return (
    <TooltipProvider>
      <div className="min-h-dvh bg-paper text-ink">
        <header className="sticky top-0 z-40 border-b border-line bg-surface">
          <div className="flex items-center justify-between gap-3 px-4 py-2">
            <div>
              <h1 className="text-xl">PRAVAH design system</h1>
              <p className="text-xs text-ink-3">Dev-only preview. All datasets are sample data.</p>
            </div>
            <ThemeToggle label={(c) => (c === "dark" ? "Switch to light theme" : "Switch to dark theme")} />
          </div>
          <div aria-hidden="true" className="weave-rail" />
        </header>
        <div className="mx-auto flex max-w-7xl gap-8 px-4 py-8">
          <nav aria-label="Sections" className="sticky top-24 hidden h-fit w-48 shrink-0 lg:block">
            <ul className="flex flex-col gap-1 text-sm">
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="block rounded-control px-2 py-1 text-ink-2 hover:bg-sunken hover:text-ink">{label}</a>
                </li>
              ))}
            </ul>
          </nav>
          <main className="flex min-w-0 flex-1 flex-col gap-12">
            <Foundations />
            <Buttons />
            <Forms />
            <Overlays />
            <StatusSection />
            <ConfidenceSection />
            <KpiPanel />
            <TableSection />
            <StatesSection />
            <Misc />
          </main>
        </div>
        <Toaster dismissLabel="Dismiss" regionLabel="Notifications" />
        <AlertAnnouncer />
      </div>
    </TooltipProvider>
  );
}
