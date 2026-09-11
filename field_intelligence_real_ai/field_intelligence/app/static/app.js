document.addEventListener("DOMContentLoaded", () => {
    loadScenarios();
    loadIncidents();
    loadAlerts();
    loadEvents();
    setupTabs();
    setupForm();
});

function setupTabs() {
    const tabBtns = document.querySelectorAll(".tab-btn");
    tabBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            tabBtns.forEach(b => b.classList.remove("active"));
            document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));

            btn.classList.add("active");
            const tabId = btn.getAttribute("data-tab");
            document.getElementById(tabId).classList.add("active");
        });
    });

    document.getElementById("btn-refresh-incidents").addEventListener("click", () => {
        loadIncidents();
        loadAlerts();
        loadEvents();
    });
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

    // Quality bar
    const qual = Math.round((data.confidence_factors?.data_quality_score || inc.data_quality_score || 0.8) * 100);
    const conf = Math.round((data.confidence_factors?.final_confidence || inc.confidence || 0.85) * 100);
    document.getElementById("insp-quality-bar").style.width = `${qual}%`;
    document.getElementById("insp-quality-text").innerText = `Overall Data Quality: ${qual}% | Fused Confidence: ${conf}%`;

    // Fusion list
    const fusionList = document.getElementById("insp-fusion-list");
    fusionList.innerHTML = "";
    const exps = data.evidence_bundle?.fusion_explanation || inc.evidence_summary?.explanation || [];
    exps.forEach(exp => {
        const li = document.createElement("li");
        li.innerText = exp;
        fusionList.appendChild(li);
    });

    // Severity list
    const sevList = document.getElementById("insp-severity-list");
    sevList.innerHTML = "";
    const sevs = data.severity_assessment?.why_this_severity || inc.severity_breakdown || [];
    sevs.forEach(s => {
        const li = document.createElement("li");
        li.innerText = s;
        sevList.appendChild(li);
    });

    // Duplicate text
    if (data.duplicate_result) {
        document.getElementById("insp-dup-text").innerText = data.duplicate_result.explanation.join(" ");
    } else {
        document.getElementById("insp-dup-text").innerText = "Incident tracked with linked field reports: " + inc.linked_report_ids.join(", ");
    }

    // Timeline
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
                    <div style="display:flex; justify-shadow:space-between; justify-content:space-between; margin-bottom: 6px;">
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
