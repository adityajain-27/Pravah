def test_testing_self_check_api(client):
    response = client.get("/api/v1/testing/self-check")
    assert response.status_code == 200
    payload = response.json()
    assert payload["integrity_rules"]["filename_inference"] == "DISABLED"


def test_testing_evaluate_api(client):
    payload = [
        {
            "sample_id": "API-EVAL-001",
            "report": {
                "report_id": "API-EVAL-001",
                "latitude": 27.58,
                "longitude": 91.86,
                "text": "A landslide has completely blocked the road and vehicles cannot pass.",
                "accessibility_status": "COMPLETELY_BLOCKED",
                "metadata": {"evaluation": True},
            },
            "expected": {
                "incident_type": "LANDSLIDE",
                "accessibility_status": "COMPLETELY_BLOCKED",
                "minimum_confidence": 0.3,
            },
        }
    ]
    response = client.post("/api/v1/testing/evaluate", json=payload)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["summary"]["total_samples"] == 1
    assert body["summary"]["pipeline_success_rate"] == 1.0
