from field_report_processor.app.field_report.validation import validate
def ingest(payload: dict):
    return validate(payload)
