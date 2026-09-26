import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../auth/state/auth_controller.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final user = auth is AuthAuthenticated ? auth.user : null;

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 28,
                backgroundColor: AppColors.teal50,
                child: Text(
                  (user?.name.isNotEmpty ?? false) ? user!.name[0].toUpperCase() : '?',
                  style: const TextStyle(color: AppColors.teal600, fontWeight: FontWeight.w700, fontSize: 20),
                ),
              ),
              const SizedBox(width: 14),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(user?.name ?? '—', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
                  Text(user?.role.label ?? '', style: const TextStyle(color: AppColors.neutral600, fontSize: 12.5)),
                ],
              ),
            ],
          ),
          const SizedBox(height: 28),
          _SettingsTile(icon: Icons.language_rounded, label: 'Language', trailing: 'English'),
          _SettingsTile(icon: Icons.wifi_off_rounded, label: 'Offline data', trailing: '3 cached routes'),
          _SettingsTile(icon: Icons.notifications_outlined, label: 'Notification preferences'),
          _SettingsTile(icon: Icons.shield_outlined, label: 'Privacy & permissions'),
          const SizedBox(height: 20),
          SizedBox(
            width: double.infinity,
            child: OutlinedButton(
              onPressed: () => ref.read(authControllerProvider.notifier).logout(),
              style: OutlinedButton.styleFrom(foregroundColor: AppColors.confirmed),
              child: const Text('Log out'),
            ),
          ),
        ],
      ),
    );
  }
}

class _SettingsTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? trailing;

  const _SettingsTile({required this.icon, required this.label, this.trailing});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(AppRadius.md),
        ),
        child: Row(
          children: [
            Icon(icon, size: 19, color: AppColors.neutral600),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500))),
            if (trailing != null)
              Text(trailing!, style: const TextStyle(fontSize: 12, color: AppColors.neutral400)),
            const SizedBox(width: 4),
            const Icon(Icons.chevron_right_rounded, size: 18, color: AppColors.neutral400),
          ],
        ),
      ),
    );
  }
}
