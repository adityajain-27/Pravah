import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/user.dart';
import '../../auth/state/auth_controller.dart';
import '../../vehicles/state/vehicle_providers.dart';
import '../data/users_repository.dart';
import 'package:pravaah/core/utils/vehicle_utils.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  Future<void> _changeLanguage(BuildContext context, WidgetRef ref, AppUser user) async {
    final chosen = await showModalBottomSheet<PreferredLanguage>(
      context: context,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: PreferredLanguage.values
              .map((l) => ListTile(
                    title: Text(l.label),
                    trailing: l == user.preferredLanguage ? const Icon(Icons.check_rounded, color: AppColors.teal600) : null,
                    onTap: () => Navigator.pop(context, l),
                  ))
              .toList(),
        ),
      ),
    );
    if (chosen == null || chosen == user.preferredLanguage) return;
    try {
      final updated = await ref.read(usersRepositoryProvider).updateSelf(user.id, preferredLanguage: chosen);
      ref.read(authControllerProvider.notifier).setUser(updated);
    } catch (err) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not update language: $err')));
      }
    }
  }

  Future<void> _confirmLogoutAll(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign out everywhere?'),
        content: const Text('This ends every active session on every device signed in to this account.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            style: TextButton.styleFrom(foregroundColor: AppColors.confirmed),
            child: const Text('Sign out everywhere'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await ref.read(authControllerProvider.notifier).logoutAllDevices();
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final user = auth is AuthLoggedIn ? auth.user : null;
    final vehicleAsync = user?.role.isDriver == true ? ref.watch(myVehicleProvider) : null;

    return Scaffold(
      appBar: AppBar(title: const Text('Profile'), backgroundColor: Colors.transparent),
      backgroundColor: AppColors.terrain,
      body: user == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 110),
              children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    gradient: AppColors.heroGradient,
                    borderRadius: BorderRadius.circular(AppRadius.xl),
                    boxShadow: [BoxShadow(color: AppColors.deepNavy.withValues(alpha: 0.25), blurRadius: 20, offset: const Offset(0, 10))],
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 58,
                        height: 58,
                        decoration: BoxDecoration(
                          gradient: AppColors.brandGradient,
                          shape: BoxShape.circle,
                          boxShadow: [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.4), blurRadius: 14)],
                        ),
                        alignment: Alignment.center,
                        child: Text(
                          user.name.isNotEmpty ? user.name[0].toUpperCase() : '?',
                          style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 22),
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(user.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Colors.white)),
                            Text(user.role.label, style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 12.5)),
                            if (user.phone != null || user.email != null)
                              Text(
                                user.phone ?? user.email!,
                                style: TextStyle(color: Colors.white.withValues(alpha: 0.4), fontSize: 11.5),
                              ),
                          ],
                        ),
                      ),
                      if (user.isVerified)
                        const Icon(Icons.verified_rounded, color: AppColors.teal300, size: 20),
                    ],
                  ),
                ),
                const SizedBox(height: 24),

                if (user.role.isFieldOfficer) ...[
                  Row(
                    children: [
                      Expanded(
                        child: _StatTile(
                          value: user.reliability != null ? '${(user.reliability! * 100).toStringAsFixed(0)}%' : '—',
                          label: 'Reliability',
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(child: _StatTile(value: '${user.reportsConfirmed}', label: 'Confirmed')),
                      const SizedBox(width: 10),
                      Expanded(child: _StatTile(value: '${user.reportsRejected}', label: 'Rejected')),
                    ],
                  ),
                  const SizedBox(height: 20),
                ],

                if (user.role.isDriver && vehicleAsync != null) ...[
                  vehicleAsync.when(
                    loading: () => const SizedBox(height: 60, child: Center(child: CircularProgressIndicator(strokeWidth: 2))),
                    error: (_, __) => const SizedBox.shrink(),
                    data: (vehicle) => vehicle == null
                        ? const SizedBox.shrink()
                        : Container(
                            padding: const EdgeInsets.all(16),
                            margin: const EdgeInsets.only(bottom: 20),
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppRadius.md)),
                            child: Row(
                              children: [
                                const Icon(Icons.local_shipping_outlined, color: AppColors.teal600),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(vehicle.regNo, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                                      Text(
                                        '${vehicleTypeLabel(vehicleTypeFromString(vehicle.type))} · ${vehicleStatusLabel(vehicleStatusFromString(vehicle.status))}',
                                        style: const TextStyle(color: AppColors.neutral600, fontSize: 11.5),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                  ),
                ],

                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.md),
                  child: Stack(
                    children: [
                      Image.asset('assets/images/map-terrain.jpg', height: 90, width: double.infinity, fit: BoxFit.cover),
                      Positioned.fill(
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              begin: Alignment.centerLeft,
                              end: Alignment.centerRight,
                              colors: [Colors.black.withValues(alpha: 0.55), Colors.black.withValues(alpha: 0.1)],
                            ),
                          ),
                        ),
                      ),
                      const Positioned(
                        left: 14,
                        top: 0,
                        bottom: 0,
                        child: Align(
                          alignment: Alignment.centerLeft,
                          child: Text(
                            'Covering North East India',
                            style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 13),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 20),

                _SettingsTile(
                  icon: Icons.language_rounded,
                  label: 'Language',
                  trailing: user.preferredLanguage.label,
                  onTap: () => _changeLanguage(context, ref, user),
                ),
                _SettingsTile(
                  icon: Icons.security_rounded,
                  label: 'Sign out everywhere',
                  onTap: () => _confirmLogoutAll(context, ref),
                ),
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

class _StatTile extends StatelessWidget {
  final String value;
  final String label;
  const _StatTile({required this.value, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppRadius.md)),
      child: Column(
        children: [
          Text(value, style: const TextStyle(color: AppColors.teal600, fontSize: 18, fontWeight: FontWeight.w800)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(color: AppColors.neutral600, fontSize: 10.5)),
        ],
      ),
    );
  }
}

class _SettingsTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String? trailing;
  final VoidCallback? onTap;

  const _SettingsTile({required this.icon, required this.label, this.trailing, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppRadius.md),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(AppRadius.md)),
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
      ),
    );
  }
}
