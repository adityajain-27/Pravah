"""
Tests for Human Verification Workflow & Audit Trail (GAP 17 & GAP 16)
"""

def test_human_verification_workflow(client):
    # 1. Create an incident via scenario execution
    sc_res = client.post("/api/v1/scenarios/scenario_1/execute")
    assert sc_res.status_code == 200
    incident_id = sc_res.json()["result"]["incident"]["incident_id"]

    # 2. Verify incident
    v_res = client.post(f"/api/v1/incidents/{incident_id}/verify?actor=OFFICER-TAWANG&notes=Verified+in+person")
    assert v_res.status_code == 200
    assert v_res.json()["incident"]["verification_status"] == "VERIFIED"

    # 3. Patch severity
    p_res = client.patch(f"/api/v1/incidents/{incident_id}/severity?severity=CRITICAL&actor=COMMANDER&notes=Escalated")
    assert p_res.status_code == 200
    assert p_res.json()["incident"]["severity"] == "CRITICAL"

    # 4. Check audit trail
    a_res = client.get(f"/api/v1/incidents/{incident_id}/audit")
    assert a_res.status_code == 200
    audits = a_res.json()
    assert len(audits) >= 2
    actions = [a["action"] for a in audits]
    assert "VERIFY" in actions
    assert "MODIFY_SEVERITY" in actions

    # 5. Check evidence view endpoint (GAP 16)
    e_res = client.get(f"/api/v1/incidents/{incident_id}/evidence")
    assert e_res.status_code == 200
    evidence_data = e_res.json()
    assert "evidence_summary" in evidence_data
    assert "severity_breakdown" in evidence_data
