"use client";

import { useState } from "react";
import { PageHeader } from "@/components/shell/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import { SupplyGapsTab } from "./SupplyGapsTab";
import { BottlenecksTab } from "./BottlenecksTab";
import { ComingSoonTab } from "./ComingSoonTab";
import { fetchAccessibility, fetchConnectivity } from "@/lib/api/situational";

type Tab = "supply" | "bottlenecks" | "connectivity" | "accessibility";

export function SituationalAwareness() {
  const t = useT("situational");
  const [tab, setTab] = useState<Tab>("supply");
  // Tabs are mounted on first open and then kept, so switching back does not refetch
  // (and the 501 tabs call their endpoint exactly once).
  const [opened, setOpened] = useState<Set<Tab>>(new Set(["supply"]));

  const onTab = (v: string) => {
    const next = v as Tab;
    setTab(next);
    setOpened((s) => (s.has(next) ? s : new Set(s).add(next)));
  };

  return (
    <div>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="px-4 py-4 lg:px-6">
        <Tabs value={tab} onValueChange={onTab}>
          <TabsList aria-label={t("tabsLabel")}>
            <TabsTrigger value="supply">{t("tabs.supply")}</TabsTrigger>
            <TabsTrigger value="bottlenecks">{t("tabs.bottlenecks")}</TabsTrigger>
            <TabsTrigger value="connectivity">{t("tabs.connectivity")}</TabsTrigger>
            <TabsTrigger value="accessibility">{t("tabs.accessibility")}</TabsTrigger>
          </TabsList>
          <TabsContent value="supply">{opened.has("supply") && <SupplyGapsTab />}</TabsContent>
          <TabsContent value="bottlenecks">{opened.has("bottlenecks") && <BottlenecksTab />}</TabsContent>
          <TabsContent value="connectivity">
            {opened.has("connectivity") && <ComingSoonTab kind="connectivity" load={fetchConnectivity} />}
          </TabsContent>
          <TabsContent value="accessibility">
            {opened.has("accessibility") && <ComingSoonTab kind="accessibility" load={fetchAccessibility} />}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
