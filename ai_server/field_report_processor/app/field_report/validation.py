from field_report_processor.app.schemas.field_report import FieldReportCreate
def validate(payload: dict) -> FieldReportCreate:
    """Typed validation entry point for field-report ingestion."""
    return FieldReportCreate.model_validate(payload)
