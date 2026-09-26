import 'alert.dart';

/// Matches notification.repository.js#listForUser's shaped row — a
/// Notification joined with its parent Alert's summary fields (the alert
/// carries the type/severity; the notification carries delivery/read
/// state). GET /notifications/me.
class NotificationItem {
  final int id;
  final int? alertId;
  final String channel; // ws | push | sms
  final String status; // queued | sent | delivered
  final DateTime? readAt;
  final DateTime createdAt;
  final AppAlert? alert;

  const NotificationItem({
    required this.id,
    this.alertId,
    required this.channel,
    required this.status,
    this.readAt,
    required this.createdAt,
    this.alert,
  });

  bool get isRead => readAt != null;

  factory NotificationItem.fromJson(Map<String, dynamic> json) {
    final alertJson = json['alert'];
    return NotificationItem(
      id: (json['notification_id'] as num).toInt(),
      alertId: (json['alert_id'] as num?)?.toInt(),
      channel: (json['channel'] as String?) ?? 'ws',
      status: (json['status'] as String?) ?? 'queued',
      readAt: json['read_at'] != null ? DateTime.tryParse(json['read_at'].toString()) : null,
      createdAt: DateTime.tryParse(json['created_at']?.toString() ?? '') ?? DateTime.now(),
      alert: alertJson is Map<String, dynamic> ? AppAlert.fromJson(alertJson) : null,
    );
  }
}
