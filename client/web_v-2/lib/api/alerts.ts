"use client";

import { http } from "@/lib/api/http";
import { toQuery } from "@/lib/api/disruptions";
import type { Alert, AlertSeverity, AlertType, Paginated } from "@/lib/types/api";

export type AlertListParams = {
  severity?: AlertSeverity;
  type?: AlertType;
  page?: number;
  limit?: number;
  source?: "sachet" | "model" | "all";
};

export function fetchAlerts(params: AlertListParams = {}): Promise<Paginated<Alert[]>> {
  return http.paginated<Alert[]>(`/alerts${toQuery(params)}`);
}
