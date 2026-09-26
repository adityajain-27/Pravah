import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';

enum SyncState { queued, sent, verified }

const _types = ['Landslide', 'Flood', 'Road damage', 'Bridge damage', 'Congestion'];

class ReportDisruptionScreen extends StatefulWidget {
  const ReportDisruptionScreen({super.key});

  @override
  State<ReportDisruptionScreen> createState() => _ReportDisruptionScreenState();
}

class _ReportDisruptionScreenState extends State<ReportDisruptionScreen> {
  String? _selectedType;
  XFile? _photo;
  final _notesCtrl = TextEditingController();

  Future<void> _pickPhoto() async {
    final photo = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 70);
    if (photo != null) setState(() => _photo = photo);
  }

  @override
  void dispose() {
    _notesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Report a disruption')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const _SectionLabel('What are you seeing?'),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _types.map((t) {
                final selected = t == _selectedType;
                return ChoiceChip(
                  label: Text(t),
                  selected: selected,
                  onSelected: (_) => setState(() => _selectedType = t),
                  selectedColor: AppColors.teal600,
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
            const _SectionLabel('Photo evidence'),
            const SizedBox(height: 10),
            GestureDetector(
              onTap: _pickPhoto,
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
                        child: Image.file(File(_photo!.path), fit: BoxFit.cover),
                      ),
              ),
            ),

            const SizedBox(height: 24),
            const _SectionLabel('Location'),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: BoxDecoration(
                color: AppColors.neutral100,
                borderRadius: BorderRadius.circular(AppRadius.md),
              ),
              child: const Row(
                children: [
                  Icon(Icons.my_location_rounded, size: 16, color: AppColors.teal600),
                  SizedBox(width: 8),
                  Text('Using current GPS location', style: TextStyle(fontSize: 12.5, color: AppColors.neutral600)),
                ],
              ),
            ),

            const SizedBox(height: 24),
            const _SectionLabel('Notes (optional)'),
            const SizedBox(height: 10),
            TextField(
              controller: _notesCtrl,
              maxLines: 3,
              decoration: const InputDecoration(hintText: 'Anything field officers should know…'),
            ),

            const SizedBox(height: 28),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _selectedType == null ? null : () {},
                child: const Text('Submit report'),
              ),
            ),
            const SizedBox(height: 8),
            const Center(
              child: Text(
                'No signal? Reports queue on-device and sync automatically once you reconnect.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.5, color: AppColors.neutral400),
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
    return Text(
      text,
      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.neutral900),
    );
  }
}

/// WhatsApp-style tick indicator, reused for offline field-report sync
/// status instead of message delivery.
class SyncTick extends StatelessWidget {
  final SyncState state;
  const SyncTick({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    switch (state) {
      case SyncState.queued:
        return const Icon(Icons.schedule_rounded, size: 14, color: AppColors.neutral400);
      case SyncState.sent:
        return const Icon(Icons.done_rounded, size: 14, color: AppColors.neutral400);
      case SyncState.verified:
        return const Icon(Icons.done_all_rounded, size: 14, color: AppColors.teal600);
    }
  }
}
