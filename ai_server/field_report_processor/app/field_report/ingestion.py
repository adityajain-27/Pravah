from app.field_report.validation import validate
def ingest(payload: dict):
    return validate(payload)
