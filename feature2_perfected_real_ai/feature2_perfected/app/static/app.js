document.addEventListener("DOMContentLoaded", () => {
    loadScenarios();
    loadIncidents();
    loadAlerts();
    loadEvents();
    loadDigitalTwinState();
    loadVehicles();
    loadSupplyInventory();
    setupTabs();
    setupForm();
    connectSSE();

    // Auto-refresh vehicles and supply every 5 seconds
    setInterval(() => {
        loadVehicles();
        loadSupplyInventory();
    }, 5000);
});

let currentMode = "REAL_GIS";

function setupTabs() {
    const tabBtns = document.querySelectorAll(".tab-btn");
    tabBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            tabBtns.forEach(b => b.classList.remove("active"));
            document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));

            btn.classList.add("active");
            const tabId = btn.getAttribute("data-tab");
            document.getElementById(tabId).classList.add("active");

            if (tabId === "tab-digital-twin") {
                loadDigitalTwinState();
                loadVehicles();
                loadSupplyInventory();
            }
        });
    });

    document.getElementById("btn-refresh-incidents").addEventListener("click", () => {
        loadIncidents();
        loadAlerts();
        loadEvents();
    });
}

function connectSSE() {
    try {
        const evtSource = new EventSource("/api/v1/digital-twin/stream");
        const dot = document.getElementById("sse-dot");
        const status = document.getElementById("sse-status");

        evtSource.onopen = () => {
            dot.className = "dot live";
            status.innerText = "SSE CONNECTED";
        };

        evtSource.onmessage = (e) => {
            const data = JSON.parse(e.data);
            console.log("SSE Event Received:", data);
            if (data.event === "INCIDENT_PROCESSED" || data.event === "MODE_SWITCHED") {
                loadDigitalTwinState();
                loadVehicles();
                loadSupplyInventory();
            }
        };

        evtSource.onerror = () => {
            dot.className = "dot error";
            status.innerText = "SSE RECONNECTING...";
        };
    } catch (e) {
        console.error("SSE connection error:", e);
    }
}

async function toggleNetworkMode() {
    const newMode = currentMode === "REAL_GIS" ? "SYNTHETIC" : "REAL_GIS";
    const btn = document.getElementById("btn-toggle-mode");
    btn.disabled = true;
    btn.innerText = "⏳ SWITCHING NETWORK...";

    try {
        const res = await fetch("/api/v1/digital-twin/mode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode: newMode })
        });
        const data = await res.json();
        currentMode = newMode;
        document.getElementById("data-mode-label").innerText = data.data_mode;
        btn.innerText = newMode === "REAL_GIS" ? "🔄 SWITCH TO SYNTHETIC (10 NODES)" : "🔄 SWITCH TO REAL GIS (22 DISTRICTS)";
        loadDigitalTwinState();
        loadVehicles();
        loadSupplyInventory();
        alert(`Network switched to ${data.data_mode} (${data.total_nodes} nodes, ${data.total_edges} corridors)`);
    } catch (e) {
        console.error("Toggle mode error:", e);
        alert("Mode switch failed.");
    } finally {
        btn.disabled = false;
    }
}

async function loadDigitalTwinState() {
    try {
        const res = await fetch("/api/v1/digital-twin/state");
        const state = await res.json();
        document.getElementById("data-mode-label").innerText = state.data_mode;
        document.getElementById("dt-blocked-val").innerText = state.blocked_edges.length;
        document.getElementById("dt-blocked-sub").innerText = `Degraded: ${state.degraded_edges.length} | Health: ${state.network_health}%`;
        document.getElementById("dt-isolated-val").innerText = state.isolated_nodes.length;
        document.getElementById("dt-isolated-sub").innerText = `Isolated: ${state.isolated_nodes.join(', ') || 'None'}`;
    } catch (e) {
        console.error("Load digital twin state error:", e);
    }
}

async function loadVehicles() {
    try {
        const res = await fetch("/api/v1/digital-twin/vehicles");
        const data = await res.json();
        document.getElementById("dt-vehicles-val").innerText = `${data.total_vehicles} (${data.rerouted_vehicles_count} Rerouted)`;

        const container = document.getElementById("dt-vehicles-list");
        container.innerHTML = "";

        if (!data.vehicles || data.vehicles.length === 0) {
            container.innerHTML = `<div class="dt-empty">No vehicles active on network.</div>`;
            return;
        }

        data.vehicles.forEach(v => {
            const card = document.createElement("div");
            card.className = "inter-card";
            const statusColor = v.status === "ARRIVED" ? "#10b981" : (v.status === "REROUTING" ? "#f59e0b" : "#38bdf8");
            card.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <strong>🚚 ${v.vehicle_id} (${v.license_plate})</strong>
                    <span class="badge" style="background:${statusColor}; color:#000;">${v.status}</span>
                </div>
                <p style="font-size:12px; margin:4px 0; color:#cbd5e1;">
                    <strong>Cargo:</strong> ${v.cargo_type} (${v.cargo_description}) | <strong>Weight:</strong> ${v.cargo_weight_kg} kg
                </p>
                <p style="font-size:11px; margin:2px 0; color:#94a3b8;">
                    <strong>Route:</strong> ${v.origin} ➔ ${v.destination} | <strong>Progress:</strong> ${v.progress_pct}% (${v.distance_covered_km}/${v.distance_total_km} km) | <strong>ETA:</strong> ${v.eta_minutes !== null ? v.eta_minutes + ' min' : 'N/A'}
                </p>
                <p style="font-size:11px; margin:2px 0; color:#94a3b8;">
                    <strong>Current GPS:</strong> ${v.current_lat.toFixed(4)}°N, ${v.current_lon.toFixed(4)}°E ${v.current_edge ? '[' + v.current_edge + ']' : ''}
                </p>
                ${v.alerts && v.alerts.length > 0 ? `<div style="font-size:11px; color:#f87171; margin-top:4px;">⚠️ ${v.alerts.join(' | ')}</div>` : ''}
            `;
            container.appendChild(card);
        });
    } catch (e) {
        console.error("Load vehicles error:", e);
    }
}

async function loadSupplyInventory() {
    try {
        const res = await fetch("/api/v1/digital-twin/supply/inventory");
        const data = await res.json();

        const container = document.getElementById("dt-supply-list");
        container.innerHTML = "";

        if (data.summary) {
            document.getElementById("dt-supply-sub").innerText = `Avg Stock: ${data.summary.average_stock_pct}% | Risk: ${data.summary.overall_priority}`;
        }

        if (!data.all_node_stocks || Object.keys(data.all_node_stocks).length === 0) {
            container.innerHTML = `<div class="dt-empty">No supply inventory data available.</div>`;
            return;
        }

        // Render top critical or first 6 nodes
        const nodesToDisplay = Object.keys(data.all_node_stocks).slice(0, 6);
        nodesToDisplay.forEach(nodeId => {
            const stocks = data.all_node_stocks[nodeId];
            const card = document.createElement("div");
            card.className = "inter-card";
            
            let stockItemsHtml = "";
            Object.keys(stocks).forEach(comm => {
                const s = stocks[comm];
                const badgeColor = s.priority === "EMERGENCY" ? "#ef4444" : (s.priority === "CRITICAL" ? "#f97316" : (s.priority === "HIGH" ? "#f59e0b" : "#10b981"));
                stockItemsHtml += `
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; margin: 3px 0;">
                        <span>📦 <strong>${comm}:</strong> ${s.stock_pct}% (${s.depletion_hours !== null ? s.depletion_hours + 'h stockout' : 'Stable'})</span>
                        <div>
                            <span class="badge" style="background:${badgeColor}; color:#000; font-size:9px; padding:2px 5px;">${s.priority}</span>
                            <button class="btn btn-sm" style="font-size:9px; padding:1px 4px; margin-left:4px;" onclick="applyResupply('${nodeId}', '${comm}', 30)">+30%</button>
                        </div>
                    </div>
                `;
            });

            card.innerHTML = `
                <strong>🏢 Node: ${nodeId}</strong>
                <div style="margin-top: 6px;">${stockItemsHtml}</div>
            `;
            container.appendChild(card);
        });
    } catch (e) {
        console.error("Load supply inventory error:", e);
    }
}

async function applyResupply(nodeId, commodity, quantityPct) {
    try {
        const res = await fetch("/api/v1/digital-twin/supply/resupply", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ node_id: nodeId, commodity: commodity, quantity_pct: quantityPct })
        });
        const data = await res.json();
        alert(data.message);
        loadSupplyInventory();
    } catch (e) {
        console.error("Resupply error:", e);
    }
}

async function loadScenarios() {
    try {
        const res = await fetch("/api/v1/scenarios");
        const scenarios = await res.json();
        const container = document.getElementById("scenario-list");
        container.innerHTML = "";

        scenarios.forEach(sc => {
            const btn = document.createElement("button");
            btn.className = "scenario-btn";
            btn.innerHTML = `<strong>${sc.name}</strong><br><small style="color:#9ca3af;">${sc.description.substring(0, 60)}...</small>`;
            btn.addEventListener("click", () => runScenario(sc.id));
            container.appendChild(btn);
        });
    } catch (e) {
        console.error("Error loading scenarios:", e);
    }
}

async function runScenario(scenarioId) {
    try {
        const res = await fetch(`/api/v1/scenarios/${scenarioId}/execute`, { method: "POST" });
        const data = await res.json();
        alert(`Scenario Executed: ${data.scenario}`);
        loadIncidents();
        loadAlerts();
        loadEvents();
        loadDigitalTwinState();
        loadVehicles();
        loadSupplyInventory();
        if (data.result && data.result.incident) {
            showInspector(data.result);
        }
    } catch (e) {
        console.error("Scenario execution error:", e);
    }
}

function setupForm() {
    const form = document.getElementById("report-form");
    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const report = {
            report_id: document.getElementById("f-report-id").value,
            latitude: parseFloat(document.getElementById("f-lat").value),
            longitude: parseFloat(document.getElementById("f-lon").value),
            text: document.getElementById("f-text").value,
            photo_urls: document.getElementById("f-photo").value ? [document.getElementById("f-photo").value] : [],
            voice_url: document.getElementById("f-voice").value || null,
            selected_severity: document.getElementById("f-sev").value,
            accessibility_status: document.getElementById("f-acc").value
        };

        try {
            const res = await fetch("/api/v1/field-reports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(report)
            });
            const result = await res.json();
            alert("Field report submitted and processed through AI pipeline!");
            loadIncidents();
            loadAlerts();
            loadEvents();
            loadDigitalTwinState();
            loadVehicles();
            loadSupplyInventory();
            showInspector(result);
        } catch (e) {
            console.error("Submit report error:", e);
        }
    });
}

async function loadIncidents() {
    try {
        const res = await fetch("/api/v1/incidents");
        const incidents = await res.json();
        document.getElementById("inc-count").innerText = incidents.length;

        const grid = document.getElementById("incidents-list");
        grid.innerHTML = "";

        if (incidents.length === 0) {
            grid.innerHTML = `<p style="color:#9ca3af;">No active incidents reported yet. Select a scenario on the left to begin.</p>`;
            return;
        }

        incidents.forEach(inc => {
            const card = document.createElement("div");
            card.className = `inc-card ${inc.severity}`;
            card.innerHTML = `
                <div class="inc-header">
                    <span class="badge ${inc.severity}">${inc.severity}</span>
                    <span style="font-size:11px; color:#38bdf8;">${inc.status}</span>
                </div>
                <div class="inc-title">${inc.primary_incident_type} — ${inc.road_name}</div>
                <div class="inc-meta">
                    <span>📍 ${inc.district}, ${inc.state}</span>
                    <span>🚗 Accessibility: <strong>${inc.accessibility_status}</strong></span>
                    <span>🎯 Confidence: ${Math.round(inc.confidence * 100)}%</span>
                </div>
            `;
            card.addEventListener("click", () => fetchAndShowIncident(inc.incident_id));
            grid.appendChild(card);
        });
    } catch (e) {
        console.error("Load incidents error:", e);
    }
}

async function fetchAndShowIncident(incidentId) {
    try {
        const incRes = await fetch(`/api/v1/incidents/${incidentId}`);
        const inc = await incRes.json();
        const timeRes = await fetch(`/api/v1/incidents/${incidentId}/timeline`);
        const timeline = await timeRes.json();

        showInspector({
            incident: inc,
            timeline: timeline,
            evidence_bundle: {
                fusion_explanation: inc.evidence_summary.explanation || []
            },
            severity_assessment: {
                why_this_severity: inc.severity_breakdown || []
            },
            confidence_factors: {
                final_confidence: inc.confidence,
                data_quality_score: inc.data_quality_score
            }
        });
    } catch (e) {
        console.error("Fetch incident error:", e);
    }
}

function showInspector(data) {
    const box = document.getElementById("inspector-box");
    box.style.display = "block";
    box.scrollIntoView({ behavior: "smooth" });

    const inc = data.incident;
    document.getElementById("insp-badge").className = `badge ${inc.severity}`;
    document.getElementById("insp-badge").innerText = inc.severity;
    document.getElementById("insp-title").innerText = `${inc.incident_id} — ${inc.primary_incident_type}`;
    document.getElementById("insp-location").innerText = `${inc.road_name} (${inc.district}, ${inc.state})`;

    const qual = Math.round((data.confidence_factors?.data_quality_score || inc.data_quality_score || 0.8) * 100);
    const conf = Math.round((data.confidence_factors?.final_confidence || inc.confidence || 0.85) * 100);
    document.getElementById("insp-quality-bar").style.width = `${qual}%`;
    document.getElementById("insp-quality-text").innerText = `Overall Data Quality: ${qual}% | Fused Confidence: ${conf}%`;

    const fusionList = document.getElementById("insp-fusion-list");
    fusionList.innerHTML = "";
    const exps = data.evidence_bundle?.fusion_explanation || inc.evidence_summary?.explanation || [];
    exps.forEach(exp => {
        const li = document.createElement("li");
        li.innerText = exp;
        fusionList.appendChild(li);
    });

    const sevList = document.getElementById("insp-severity-list");
    sevList.innerHTML = "";
    const sevs = data.severity_assessment?.why_this_severity || inc.severity_breakdown || [];
    sevs.forEach(s => {
        const li = document.createElement("li");
        li.innerText = s;
        sevList.appendChild(li);
    });

    if (data.duplicate_result) {
        document.getElementById("insp-dup-text").innerText = data.duplicate_result.explanation.join(" ");
    } else {
        document.getElementById("insp-dup-text").innerText = "Incident tracked with linked field reports: " + inc.linked_report_ids.join(", ");
    }

    const tlContainer = document.getElementById("insp-timeline");
    tlContainer.innerHTML = "";
    const timeline = data.timeline || [];
    timeline.forEach(t => {
        const item = document.createElement("div");
        item.className = "timeline-item";
        item.innerHTML = `<strong>[${t.state}] ${new Date(t.timestamp).toLocaleTimeString()}</strong> <span>${t.note}</span>`;
        tlContainer.appendChild(item);
    });
}

function closeInspector() {
    document.getElementById("inspector-box").style.display = "none";
}

async function loadAlerts() {
    try {
        const res = await fetch("/api/v1/alerts");
        const alerts = await res.json();
        document.getElementById("alert-count").innerText = alerts.length;

        const feed = document.getElementById("alerts-feed");
        feed.innerHTML = "";

        alerts.forEach(a => {
            const item = document.createElement("div");
            item.className = `alert-item ${a.alert_level}`;
            item.innerHTML = `
                <div>
                    <span class="badge ${a.alert_level.includes('CRITICAL') ? 'CRITICAL' : 'HIGH'}">${a.alert_level}</span>
                    <strong style="margin-left: 10px;">${a.title}</strong>
                    <p style="font-size:12px; color:#9ca3af; margin-top: 4px;">${a.message}</p>
                </div>
                <div style="font-size:11px; color:#38bdf8;">${new Date(a.created_at).toLocaleTimeString()}</div>
            `;
            feed.appendChild(item);
        });
    } catch (e) {
        console.error("Load alerts error:", e);
    }
}

async function loadEvents() {
    try {
        const res = await fetch("/api/v1/scenarios/events/stream");
        const events = await res.json();
        document.getElementById("event-count").innerText = events.length;

        const feed = document.getElementById("events-feed");
        feed.innerHTML = "";

        events.forEach(e => {
            const item = document.createElement("div");
            item.className = "event-item";
            item.innerHTML = `
                <div style="width:100%;">
                    <div style="display:flex; justify-content:space-between; margin-bottom: 6px;">
                        <strong style="color:#06b6d4;">${e.event_type}</strong>
                        <span style="font-size:11px; color:#9ca3af;">Target Systems: ${e.affected_targets.join(", ")}</span>
                    </div>
                    <pre class="code-block">${JSON.stringify(e, null, 2)}</pre>
                </div>
            `;
            feed.appendChild(item);
        });
    } catch (e) {
        console.error("Load events error:", e);
    }
}

async function runWhatIfSimulation() {
    const roadSelect = document.getElementById("dt-sim-road");
    const roadId = roadSelect.value;
    const btn = document.getElementById("btn-run-sim");
    const output = document.getElementById("dt-sim-results");
    const interventionsList = document.getElementById("dt-interventions-list");

    btn.innerText = "⏳ RUNNING SIMULATION...";
    btn.disabled = true;

    try {
        const res = await fetch("/api/v1/digital-twin/simulate/road-failure", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ road_id_or_edge_id: roadId })
        });
        const data = await res.json();

        document.getElementById("dt-resilience-val").innerHTML = `${data.network_resilience_after} <span class="dt-unit">/ 100</span>`;
        document.getElementById("dt-resilience-sub").innerText = `Baseline: ${data.network_resilience_before} | Change: ${data.network_resilience_change}`;
        document.getElementById("dt-isolated-val").innerText = data.isolated_nodes_after;
        document.getElementById("dt-isolated-sub").innerText = `List: ${data.isolated_nodes_list.join(", ") || 'None'}`;
        document.getElementById("dt-vehicles-val").innerText = `${data.travel_time_change.delay_minutes !== null ? data.travel_time_change.delay_minutes + ' min' : 'UNREACHABLE'}`;
        document.getElementById("dt-supply-sub").innerText = `Status: ${data.supply_impact.overall_priority}`;

        output.style.display = "block";
        output.innerHTML = `
            <div class="sim-card">
                <h4>🔮 SIMULATION RESULTS: ${roadId} FAILURE</h4>
                <p><strong>Isolated Villages / Nodes:</strong> ${data.isolated_nodes_after} (${data.isolated_nodes_list.join(', ') || 'None'})</p>
                <p><strong>Travel Time Change:</strong> ${data.travel_time_change.delay_minutes !== null ? '+' + data.travel_time_change.delay_minutes + ' mins delay' : 'UNREACHABLE ROUTE'} (${data.travel_time_change.accessibility_status})</p>
                <p><strong>Population Impacted:</strong> ${data.population_impact.total_affected.toLocaleString()} residents</p>
                <p><strong>Supply Depletion Risk:</strong> ${data.supply_impact.overall_priority} (${data.supply_impact.disrupted_commodities.join(', ')})</p>
                <p><strong>Resilience Impact:</strong> ${data.network_resilience_before} → ${data.network_resilience_after} (${data.network_resilience_change})</p>
            </div>
        `;

        if (data.recommended_interventions && data.recommended_interventions.length > 0) {
            interventionsList.innerHTML = "";
            data.recommended_interventions.forEach(rec => {
                const item = document.createElement("div");
                item.className = "inter-card";
                item.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:center;">
                        <strong>${rec.option_id}: ${rec.title}</strong>
                        <span class="badge badge-primary">Utility: ${rec.utility_score}</span>
                    </div>
                    <p style="font-size:12px; margin: 4px 0; color:#cbd5e1;">Type: ${rec.action_type} | Est. Cost: \$${rec.estimated_cost.toLocaleString()} | Execution: ${rec.implementation_time_hours}h</p>
                    <ul style="font-size:11px; color:#94a3b8; padding-left:15px; margin:2px 0;">
                        ${rec.justification.map(j => `<li>${j}</li>`).join('')}
                    </ul>
                `;
                interventionsList.appendChild(item);
            });
        }
    } catch (e) {
        console.error("Simulation error:", e);
        alert("Simulation failed: " + e.message);
    } finally {
        btn.innerText = "⚡ SIMULATE ROAD FAILURE";
        btn.disabled = false;
    }
}
