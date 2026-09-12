from field_report_processor.app.config import BASE_RADIUS_M
def base_radius(incident): return BASE_RADIUS_M.get(incident,'OTHER' and 150)
