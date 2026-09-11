def adjust(radius, confidence, agreement, conflict):
 factor=1.12-(.18*confidence+.12*agreement)+.22*conflict
 return radius*max(.75,min(1.35,factor)),factor
