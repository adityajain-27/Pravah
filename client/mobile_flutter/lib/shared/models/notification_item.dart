/// Prisma `AlertType` enum.
String alertTypeLabel(String raw) => switch (raw) {
      'blocked_road' => 'Blocked road',
      'high_risk' => 'High risk',
      'delay' => 'Delay',
      'district_cutoff' => 'District cut off',
      _ => raw,
    };

/// The nested alert — exactly ALERT_SELECT in notification.repository.js
/// (no geom: it's deliberately excluded there so the payload doesn't ship
/// a geometry blob to a phone that never draws it).
class NotificationAlert {
  final int id;
  final String type;
  final String severity; // info|warning|critical|emergency
  final int? disruptionId;
  final int? tripId;
  final int? zoneId;
  final DateTime createdAt;

  const NotificationAlert({
    required this.id,
    required this.type,
    required this.severity,
    required this.createdAt,
    this.disruptionId,
    this.tripId,
    this.zoneId,
  });

  factory NotificationAlert.fromJson(Map<String, dynamic> json) {
    return NotificationAlert(
      id: json['alert_id'] as int,
      type: json['type'] as String,
      severity: json['severity'] as String,
      disruptionId: json['disruption_id'] as int?,
      tripId: json['trip_id'] as int?,
      zoneId: json['zone_id'] as int?,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}

/// One row from GET /notifications/me — select shape from
/// notification.repository.js#listForUser exactly. A Notification has no
/// type/severity of its own; that lives entirely on the nested `alert`,
/// which the server includes for exactly that reason.
class NotificationItem {
  final int id;
  final int? alertId;
  final String channel; // ws|push|sms
  final String status; // queued|sent|delivered
  final DateTime? readAt;
  final DateTime createdAt;
  final NotificationAlert? alert;

  const NotificationItem({
    required this.id,
    required this.channel,
    required this.status,
    required this.createdAt,
    this.alertId,
    this.readAt,
    this.alert,
  });

  bool get isRead => readAt != null;

  NotificationItem copyWith({DateTime? readAt}) {
    return NotificationItem(
      id: id,
      alertId: alertId,
      channel: channel,
      status: status,
      createdAt: createdAt,
      readAt: readAt ?? this.readAt,
      alert: alert,
    );
  }

  factory NotificationItem.fromJson(Map<String, dynamic> json) {
    return NotificationItem(
      id: json['notification_id'] as int,
      alertId: json['alert_id'] as int?,
      channel: json['channel'] as String,
      status: json['status'] as String,
      readAt: json['read_at'] != null ? DateTime.tryParse(json['read_at'] as String) : null,
      createdAt: DateTime.parse(json['created_at'] as String),
      alert: json['alert'] != null ? NotificationAlert.fromJson(json['alert'] as Map<String, dynamic>) : null,
    );
  }
}
