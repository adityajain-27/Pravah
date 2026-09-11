from fastapi.testclient import TestClient

from app.main import app
from app.digital_twin.testing.evaluator import Feature2EvaluationEngine
from app.digital_twin.testing.models import Feature2GroundTruth, Feature2TestCase

client = TestClient(app)


def test_feature2_testing_self_check():
    r = client.get('/api/v1/digital-twin/testing/self-check')
    assert r.status_code == 200
    assert r.json()['integrity_rules']['no_fake_road_for_unmatched_gps'] is True


def test_feature2_runtime_smoke_endpoint():
    r = client.post('/api/v1/digital-twin/testing/runtime-smoke')
    assert r.status_code == 200
    assert r.json()['status'] == 'PASS'


def test_unknown_incident_impact_does_not_fabricate():
    r = client.post('/api/v1/digital-twin/initialize')
    assert r.status_code == 200
    r = client.get('/api/v1/digital-twin/impact/THIS-DOES-NOT-EXIST')
    assert r.status_code == 404


def test_evaluation_engine_unmatched_integrity():
    case = Feature2TestCase(
        sample_id='NEG-1', incident_id='NEG-1', data_mode='REAL_GIS',
        incident_type='FLOOD', accessibility_status='DEGRADED',
        latitude=10.0, longitude=70.0,
        ground_truth=Feature2GroundTruth(mapping_status='UNMATCHED', expect_resilience_drop=False),
    )
    result = Feature2EvaluationEngine().evaluate_case(case)
    assert result.mapping_status == 'UNMATCHED'
    assert result.matched_edge_id is None
    assert result.passed is True
