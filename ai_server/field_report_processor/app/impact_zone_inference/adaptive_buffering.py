def radius(base, gps_accuracy, evidence_confidence, agreement, spread, supports):
 uncertainty=(gps_accuracy or 30)*.8; corroboration=min(80,supports*25+agreement*55); spatial=min(500,spread*.35)
 return max(50,base+uncertainty+spatial-corroboration),{'base_radius_m':base,'gps_uncertainty_adjustment_m':uncertainty,'cluster_spread_adjustment_m':spatial,'corroboration_reduction_m':corroboration}
