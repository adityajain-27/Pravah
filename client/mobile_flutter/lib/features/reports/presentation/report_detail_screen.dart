import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/field_report.dart';
import '../../../shared/models/user.dart';
import '../../profile/data/users_repository.dart';
import '../state/report_providers.dart';

class ReportDetailScreen extends ConsumerStatefulWidget {
  final int reportId;
  const ReportDetailScreen({super.key, required this.reportId});

  @override
  ConsumerState<ReportDetailScreen> createState() => _ReportDetailScreenState();
}

class _ReportDetailScreenState extends ConsumerState<ReportDetailScreen> {
  FieldReport? _report;
  AppUser? _reporter;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final report = await ref.read(fieldReportsRepositoryProvider).getById(widget.reportId);
      AppUser? reporter;
      if (report.reporterId != null) {
        try {
          reporter = await ref.read(usersRepositoryProvider).getById(report.reporterId!);
        } catch (_) {
          // Reporter lookup is a nice-to-have — a failure here shouldn't
          // block viewing the report itself.
        }
      }
      setState(() {
        _report = report;
        _reporter = reporter;
        _loading = false;
      });
    } catch (err) {
      setState(() {
        _error = err.toString();
        _loading = false;
      });
    }
  }

  Future<void> _act(String status) async {
    final updated = await ref.read(reportActionControllerProvider.notifier).setStatus(widget.reportId, status);
    if (updated != null && mounted) {
      ref.invalidate(pendingReportsProvider);
      setState(() => _report = updated);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(status == 'confirmed' ? 'Report confirmed' : 'Report rejected')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final actionState = ref.watch(reportActionControllerProvider);
    final busy = actionState is AsyncLoading;

    return Scaffold(
      appBar: AppBar(title: const Text('Field report')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        TextButton(onPressed: _load, child: const Text('Retry')),
                      ],
                    ),
                  ),
                )
              : _report == null
                  ? const SizedBox.shrink()
                  : ListView(
                      padding: const EdgeInsets.all(20),
                      children: [
                        Row(
                          children: [
                            _StatusBadge(status: _report!.status),
                            const Spacer(),
                            Text(
                              '#${_report!.id}',
                              style: const TextStyle(color: AppColors.neutral400, fontSize: 12),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          fieldReportTypeLabel(_report!.type),
                          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Severity: ${_report!.severity[0].toUpperCase()}${_report!.severity.substring(1)}',
                          style: const TextStyle(color: AppColors.neutral600, fontSize: 13),
                        ),
                        const SizedBox(height: 20),
                        _DetailRow(
                          icon: Icons.my_location_rounded,
                          label: 'Location',
                          value: _report!.lat != null && _report!.lon != null
                              ? '${_report!.lat!.toStringAsFixed(5)}, ${_report!.lon!.toStringAsFixed(5)}'
                              : 'Not available',
                        ),
                        if (_report!.gpsAccuracyM != null)
                          _DetailRow(
                            icon: Icons.gps_fixed_rounded,
                            label: 'GPS accuracy',
                            value: '±${_report!.gpsAccuracyM!.toStringAsFixed(0)} m',
                          ),
                        if (_report!.snapDistanceM != null)
                          _DetailRow(
                            icon: Icons.alt_route_rounded,
                            label: 'Snapped to road',
                            value: '${_report!.snapDistanceM!.toStringAsFixed(0)} m away',
                          ),
                        _DetailRow(
                          icon: Icons.schedule_rounded,
                          label: 'Captured',
                          value: _report!.capturedAt.toLocal().toString().split('.').first,
                        ),
                        _DetailRow(
                          icon: Icons.person_outline_rounded,
                          label: 'Reporter',
                          value: _reporter != null
                              ? '${_reporter!.name}${_reporter!.reliability != null ? ' · ${(_reporter!.reliability! * 100).toStringAsFixed(0)}% reliable' : ''}'
                              : (_report!.reporterId ?? 'Unknown'),
                        ),
                        if (_report!.photoKeys.isNotEmpty) ...[
                          const SizedBox(height: 20),
                          const Text('Photo evidence', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                          const SizedBox(height: 8),
                          // No GET endpoint currently returns a downloadable
                          // URL for a stored photo_key — the server keeps
                          // that presigning strictly internal (only the ML
                          // scoring pipeline uses it). Showing the raw key
                          // instead of faking an <img> that would 403.
                          ...(_report!.photoKeys.map(
                            (k) => Padding(
                              padding: const EdgeInsets.only(bottom: 6),
                              child: Text(k, style: const TextStyle(color: AppColors.neutral400, fontSize: 11)),
                            ),
                          )),
                        ],
                        const SizedBox(height: 28),
                        if (_report!.status == FieldReportStatus.pending)
                          Row(
                            children: [
                              Expanded(
                                child: OutlinedButton(
                                  onPressed: busy ? null : () => _act('rejected'),
                                  style: OutlinedButton.styleFrom(foregroundColor: AppColors.confirmed),
                                  child: const Text('Reject'),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: ElevatedButton(
                                  onPressed: busy ? null : () => _act('confirmed'),
                                  child: busy
                                      ? const SizedBox(
                                          height: 18,
                                          width: 18,
                                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                        )
                                      : const Text('Confirm'),
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
    );
  }
}

class _StatusBadge extends StatelessWidget {
  final FieldReportStatus status;
  const _StatusBadge({required this.status});

  Color get _color {
    switch (status) {
      case FieldReportStatus.pending:
        return AppColors.predicted;
      case FieldReportStatus.confirmed:
        return AppColors.resolved;
      case FieldReportStatus.rejected:
        return AppColors.confirmed;
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: _color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(999)),
      child: Text(status.label, style: TextStyle(color: _color, fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  const _DetailRow({required this.icon, required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: AppColors.neutral400),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(color: AppColors.neutral600, fontSize: 11.5)),
                Text(value, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
