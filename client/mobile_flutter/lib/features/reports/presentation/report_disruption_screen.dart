import '../../../shared/widgets/safe_asset_image.dart';
import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:latlong2/latlong.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/field_report.dart';
import '../../../shared/widgets/gradient_button.dart';
import '../state/report_providers.dart';
import 'location_picker_screen.dart';

class ReportDisruptionScreen extends ConsumerStatefulWidget {
  const ReportDisruptionScreen({super.key});

  @override
  ConsumerState<ReportDisruptionScreen> createState() => _ReportDisruptionScreenState();
}

class _ReportDisruptionScreenState extends ConsumerState<ReportDisruptionScreen> {
  String? _selectedType;
  String _severity = 'medium';
  XFile? _photo;
  final _notesCtrl = TextEditingController();
  // Only used when the "Other" type is selected: a short name for what the
  // reporter is seeing (e.g. "Fallen tree"). Sent as the first line of the
  // note, since the server has no separate field for it.
  final _otherCtrl = TextEditingController();

  // Either a live device GPS fix (with a real accuracy figure) or a
  // hand-placed pin from LocationPickerScreen (accuracy unknown — the
  // report is about somewhere the reporter isn't necessarily standing).
  // Both are valid; the server processes either, it just can't be as
  // confident about a pin it has no device accuracy for.
  double? _lat;
  double? _lon;
  double? _gpsAccuracyM;
  bool _isManualLocation = false;
  bool _locating = false;
  String? _locationError;

  @override
  void initState() {
    super.initState();
    _locate();
    _recoverLostPhoto();
  }

  // Android can kill the activity while the camera is open; image_picker
  // hands the photo back here on restart.
  Future<void> _recoverLostPhoto() async {
    try {
      final lost = await ImagePicker().retrieveLostData();
      if (!lost.isEmpty && lost.file != null && mounted) setState(() => _photo = lost.file);
    } catch (_) {}
  }

  Future<void> _locate() async {
    if (_locating) return;
    setState(() {
      _locating = true;
      _locationError = null;
    });
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) throw Exception('Location services are off.');

      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied || permission == LocationPermission.deniedForever) {
        throw Exception('Location permission is required to report a disruption.');
      }

      // high accuracy (12s) -> last known fix -> low accuracy (10s).
      // Never wait forever.
      Position? pos;
      try {
        pos = await Geolocator.getCurrentPosition(
          desiredAccuracy: LocationAccuracy.high,
          timeLimit: const Duration(seconds: 12),
        );
      } on TimeoutException {
        pos = null;
      }
      pos ??= await Geolocator.getLastKnownPosition();
      pos ??= await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.low,
        timeLimit: const Duration(seconds: 10),
      );

      if (!mounted) return;
      setState(() {
        _lat = pos!.latitude;
        _lon = pos.longitude;
        _gpsAccuracyM = pos.accuracy;
        _isManualLocation = false;
        _locating = false;
      });
    } on TimeoutException {
      if (!mounted) return;
      setState(() {
        _locationError = 'Could not get a GPS fix. Tap refresh or pin the location on the map.';
        _locating = false;
      });
    } catch (err) {
      // No live fix — not a dead end. The reporter can still hand-place a
      // pin via _pickLocationOnMap, so we surface this as informational
      // rather than blocking the whole form.
      if (!mounted) return;
      setState(() {
        _locationError = err.toString().replaceFirst('Exception: ', '');
        _locating = false;
      });
    }
  }

  /// Lets the reporter place a pin anywhere — the "reporting a disaster
  /// somewhere else while sitting at home" case the coordinates payload is
  /// built to support. No gps_accuracy_m is attached to a manual pin: that
  /// field means "this is how precise the device's own GPS fix was," which
  /// is simply not a thing that applies to a point someone chose by hand.
  Future<void> _pickLocationOnMap() async {
    final start = (_lat != null && _lon != null)
        ? LatLng(_lat!, _lon!)
        : const LatLng(26.2, 92.9); // roughly central Assam, same fallback as the live map
    // rootNavigator: full-screen, above the floating bottom nav bar.
    final picked = await Navigator.of(context, rootNavigator: true).push<PickedLocation>(
      MaterialPageRoute(builder: (_) => LocationPickerScreen(initialCenter: start)),
    );
    if (picked == null) return;
    setState(() {
      _lat = picked.lat;
      _lon = picked.lon;
      _gpsAccuracyM = null;
      _isManualLocation = true;
      _locationError = null;
    });
  }

  Future<void> _pickPhoto() async {
    HapticFeedback.lightImpact();
    // maxWidth keeps uploads small, so they finish on weak mountain networks.
    final photo = await ImagePicker().pickImage(
      source: ImageSource.camera,
      imageQuality: 70,
      maxWidth: 1600,
    );
    if (photo != null && mounted) setState(() => _photo = photo);
  }

  Future<void> _submit() async {
    if (_selectedType == null || _lat == null || _lon == null) return;
    FocusScope.of(context).unfocus();

    final other = _otherCtrl.text.trim();
    final notes = _notesCtrl.text.trim();
    final composedNote = [
      if (_selectedType == 'other' && other.isNotEmpty) 'Other: $other',
      if (notes.isNotEmpty) notes,
    ].join('\n');

    await ref.read(submitReportControllerProvider.notifier).submit(
          lon: _lon!,
          lat: _lat!,
          type: _selectedType!,
          severity: _severity,
          photo: _photo != null ? File(_photo!.path) : null,
          gpsAccuracyM: _gpsAccuracyM,
          note: composedNote.isEmpty ? null : composedNote,
        );
  }

  void _resetForm() {
    ref.read(submitReportControllerProvider.notifier).reset();
    setState(() {
      _selectedType = null;
      _severity = 'medium';
      _photo = null;
      _notesCtrl.clear();
      _otherCtrl.clear();
    });
  }

  @override
  void dispose() {
    _notesCtrl.dispose();
    _otherCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final submitState = ref.watch(submitReportControllerProvider);
    final queuedCount = ref.watch(queuedReportCountProvider).valueOrNull ?? 0;

    if (submitState is SubmitSuccess || submitState is SubmitQueuedOffline) {
      final queued = submitState is SubmitQueuedOffline;
      final slow = submitState is SubmitQueuedOffline && submitState.slowConnection;
      return Scaffold(
        appBar: AppBar(title: const Text('Report a disruption')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  queued ? Icons.cloud_off_rounded : Icons.check_circle_rounded,
                  color: queued ? AppColors.predicted : AppColors.resolved,
                  size: 48,
                ),
                const SizedBox(height: 16),
                Text(
                  queued
                      ? 'Saved — will sync automatically'
                      : (submitState as SubmitSuccess).wasDuplicate
                          ? 'Already submitted'
                          : 'Report submitted',
                  style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 6),
                Text(
                  queued
                      ? (slow
                          ? 'Your connection is weak or the server is slow. The report is safe on your device and will be sent automatically — track it on Home.'
                          : "No internet right now — this report is saved on your device and will send the moment you're back online.")
                      : 'It will show as pending until an officer reviews it.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: AppColors.neutral600, fontSize: 13),
                ),
                const SizedBox(height: 24),
                GradientButton(onPressed: _resetForm, child: const Text('Report another')),
              ],
            ),
          ),
        ),
      );
    }

    final busy = submitState is SubmitUploadingPhoto || submitState is SubmitInFlight;
    final canSubmit = _selectedType != null &&
        (_selectedType != 'other' || _otherCtrl.text.trim().length >= 3) &&
        _lat != null &&
        _lon != null &&
        !busy;

    return Scaffold(
      appBar: AppBar(title: const Text('Report a disruption')),
      body: Column(
        children: [
          Expanded(
            child: SingleChildScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (queuedCount > 0) ...[
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: AppColors.predicted.withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(AppRadius.md),
                        border: Border.all(color: AppColors.predicted.withValues(alpha: 0.2)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.cloud_off_rounded, size: 16, color: AppColors.predicted),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              '$queuedCount report${queuedCount == 1 ? '' : 's'} waiting to sync',
                              style: const TextStyle(color: AppColors.predicted, fontSize: 12.5, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 20),
                  ],

                  const _SectionLabel('What are you seeing?'),
                  const SizedBox(height: 10),
                  GridView.count(
                    crossAxisCount: 2,
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    mainAxisSpacing: 10,
                    crossAxisSpacing: 10,
                    childAspectRatio: 1.4,
                    children: kFieldReportTypes.map<Widget>((t) {
                      final selected = t == _selectedType;
                      final VoidCallback? onTap = busy
                          ? null
                          : () {
                              HapticFeedback.selectionClick();
                              setState(() => _selectedType = t);
                            };
                      if (t == 'other') return _OtherTypeCard(selected: selected, onTap: onTap);
                      return _TypePhotoCard(type: t, selected: selected, onTap: onTap);
                    }).toList(),
                  ),
                  if (_selectedType == 'other') ...[
                    const SizedBox(height: 14),
                    TextField(
                      controller: _otherCtrl,
                      enabled: !busy,
                      maxLength: 60,
                      textCapitalization: TextCapitalization.sentences,
                      onChanged: (_) => setState(() {}),
                      decoration: const InputDecoration(
                        labelText: 'What is it? (required)',
                        hintText: 'e.g. Fallen tree, Fire, Rockfall on side road',
                      ),
                    ),
                  ],

                  const SizedBox(height: 24),
                  const _SectionLabel('Severity'),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    children: kFieldReportSeverities.map((s) {
                      final selected = s == _severity;
                      return ChoiceChip(
                        label: Text(s[0].toUpperCase() + s.substring(1)),
                        selected: selected,
                        onSelected: busy
                            ? null
                            : (_) {
                                HapticFeedback.selectionClick();
                                setState(() => _severity = s);
                              },
                        selectedColor: AppColors.predicted,
                        labelStyle: TextStyle(
                          color: selected ? Colors.white : AppColors.neutral900,
                          fontWeight: FontWeight.w600,
                          fontSize: 12.5,
                        ),
                        backgroundColor: AppColors.neutral100,
                        side: BorderSide.none,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                      );
                    }).toList(),
                  ),

                  const SizedBox(height: 24),
                  const _SectionLabel('Photo evidence (optional)'),
                  const SizedBox(height: 10),
                  GestureDetector(
                    onTap: busy ? null : _pickPhoto,
                    child: Container(
                      height: 160,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: AppColors.neutral100,
                        borderRadius: BorderRadius.circular(AppRadius.lg),
                        border: Border.all(color: AppColors.neutral200),
                      ),
                      child: _photo == null
                          ? const Center(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(Icons.camera_alt_outlined, color: AppColors.neutral400, size: 28),
                                  SizedBox(height: 8),
                                  Text('Tap to capture a photo', style: TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                                ],
                              ),
                            )
                          : ClipRRect(
                              borderRadius: BorderRadius.circular(AppRadius.lg),
                              child: Image.file(File(_photo!.path), fit: BoxFit.cover, width: double.infinity),
                            ),
                    ),
                  ),

                  const SizedBox(height: 24),
                  const _SectionLabel('Location'),
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                    decoration: BoxDecoration(color: AppColors.neutral100, borderRadius: BorderRadius.circular(AppRadius.md)),
                    child: Row(
                      children: [
                        Icon(
                          _locating
                              ? Icons.location_searching_rounded
                              : _isManualLocation
                                  ? Icons.location_on_rounded
                                  : Icons.my_location_rounded,
                          size: 16,
                          color: _locationError != null && _lat == null ? AppColors.confirmed : AppColors.teal600,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            _locating
                                ? 'Getting your location…'
                                : _lat != null
                                    ? '${_lat!.toStringAsFixed(5)}, ${_lon!.toStringAsFixed(5)}'
                                        '${_isManualLocation ? ' (pinned manually)' : ' (±${_gpsAccuracyM!.toStringAsFixed(0)}m)'}'
                                    : (_locationError ?? 'Location unavailable'),
                            style: TextStyle(
                              fontSize: 12.5,
                              color: _locationError != null && _lat == null ? AppColors.confirmed : AppColors.neutral600,
                            ),
                          ),
                        ),
                        if (!_locating)
                          IconButton(
                            icon: const Icon(Icons.refresh_rounded, size: 18),
                            tooltip: 'Use my current location',
                            onPressed: busy ? null : _locate,
                            visualDensity: VisualDensity.compact,
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  GestureDetector(
                    onTap: busy ? null : _pickLocationOnMap,
                    child: Row(
                      children: [
                        Icon(Icons.map_rounded, size: 14, color: AppColors.teal600),
                        const SizedBox(width: 6),
                        Text(
                          "Not at the incident? Pin it on the map",
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: busy ? AppColors.neutral400 : AppColors.teal600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (_isManualLocation) ...[
                    const SizedBox(height: 6),
                    const Text(
                      "This report will still be processed — reports away from the reporter's own GPS are just weighed a little more cautiously.",
                      style: TextStyle(fontSize: 11.5, color: AppColors.neutral600, fontStyle: FontStyle.italic),
                    ),
                  ],

                  const SizedBox(height: 24),
                  const _SectionLabel('Notes (optional)'),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _notesCtrl,
                    maxLines: 3,
                    enabled: !busy,
                    decoration: const InputDecoration(hintText: 'Anything field officers should know…'),
                  ),
                  const SizedBox(height: 8),
                ],
              ),
            ),
          ),
          _buildFooter(submitState, busy, canSubmit),
        ],
      ),
    );
  }

  /// Sticky submit bar. It sits above HomeShell's floating nav bar
  /// (66px tall + max(system inset, 12) + 12px gap), so it can never hide
  /// behind it, in full-screen or gesture-nav mode. When the keyboard is
  /// open the nav bar is under the keyboard, so the clearance is dropped.
  Widget _buildFooter(SubmitReportState submitState, bool busy, bool canSubmit) {
    final keyboardOpen = MediaQuery.viewInsetsOf(context).bottom > 0;
    final view = View.of(context);
    final sysBottom = view.padding.bottom / view.devicePixelRatio;
    final bottomPad = keyboardOpen ? 12.0 : (sysBottom > 12 ? sysBottom : 12.0) + 66 + 12;

    String? hint;
    if (!busy) {
      if (_selectedType == null) {
        hint = 'Pick what you are seeing to enable submit';
      } else if (_selectedType == 'other' && _otherCtrl.text.trim().length < 3) {
        hint = 'Tell us what it is (e.g. "Fallen tree") to enable submit';
      } else if (_lat == null) {
        hint = _locating
            ? 'Waiting for your location…'
            : 'Location needed — tap refresh, or pin it on the map';
      }
    }

    return Container(
      padding: EdgeInsets.fromLTRB(20, 10, 20, bottomPad),
      decoration: BoxDecoration(
        color: Theme.of(context).scaffoldBackgroundColor,
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 12, offset: const Offset(0, -4))],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (submitState is SubmitFailure)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(submitState.message, style: const TextStyle(color: AppColors.confirmed, fontSize: 12.5)),
            ),
          if (hint != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text(hint, style: const TextStyle(color: AppColors.neutral600, fontSize: 12)),
            ),
          GradientButton(
            onPressed: canSubmit ? _submit : null,
            child: busy
                ? Text(submitState is SubmitUploadingPhoto ? 'Uploading photo…' : 'Submitting…')
                : const Text('Submit report'),
          ),
        ],
      ),
    );
  }
}

class _TypePhotoCard extends StatelessWidget {
  final String type;
  final bool selected;
  final VoidCallback? onTap;
  const _TypePhotoCard({required this.type, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: selected ? AppColors.teal500 : Colors.transparent, width: 2.5),
          boxShadow: selected
              ? [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.35), blurRadius: 14, offset: const Offset(0, 6))]
              : [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 10, offset: const Offset(0, 4))],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(AppRadius.lg - 2),
          child: Stack(
            fit: StackFit.expand,
            children: [
              SafeAssetImage(fieldReportTypeImage(type)),
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Colors.black.withValues(alpha: selected ? 0.75 : 0.55)],
                    stops: const [0.4, 1.0],
                  ),
                ),
              ),
              Positioned(
                left: 10,
                right: 10,
                bottom: 10,
                child: Text(
                  fieldReportTypeLabel(type),
                  style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 12.5),
                ),
              ),
              if (selected)
                Positioned(
                  top: 8,
                  right: 8,
                  child: Container(
                    padding: const EdgeInsets.all(3),
                    decoration: BoxDecoration(color: AppColors.teal500, shape: BoxShape.circle),
                    child: const Icon(Icons.check_rounded, color: Colors.white, size: 14),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// "Something else" card — for anything the five photo types don't cover.
class _OtherTypeCard extends StatelessWidget {
  final bool selected;
  final VoidCallback? onTap;
  const _OtherTypeCard({required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: selected ? AppColors.teal500.withValues(alpha: 0.08) : AppColors.neutral100,
          borderRadius: BorderRadius.circular(AppRadius.lg),
          border: Border.all(color: selected ? AppColors.teal500 : AppColors.neutral200, width: selected ? 2.5 : 1.5),
        ),
        child: Stack(
          children: [
            Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.add_circle_outline_rounded,
                      size: 32, color: selected ? AppColors.teal600 : AppColors.neutral600),
                  const SizedBox(height: 8),
                  const Text('Other', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                  const SizedBox(height: 2),
                  const Text('Something else', style: TextStyle(color: AppColors.neutral600, fontSize: 11)),
                ],
              ),
            ),
            if (selected)
              Positioned(
                top: 8,
                right: 8,
                child: Container(
                  padding: const EdgeInsets.all(3),
                  decoration: BoxDecoration(color: AppColors.teal500, shape: BoxShape.circle),
                  child: const Icon(Icons.check_rounded, color: Colors.white, size: 14),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _SectionLabel extends StatelessWidget {
  final String text;
  const _SectionLabel(this.text);

  @override
  Widget build(BuildContext context) {
    return Text(text, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.neutral900));
  }
}
