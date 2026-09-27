import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/app_colors.dart';
import '../../auth/state/auth_controller.dart';
import '../../notifications/state/notification_providers.dart';

class _TabDef {
  final IconData icon;
  final String label;
  final int branchIndex; // index into the router's fixed 5-branch list
  const _TabDef(this.icon, this.label, this.branchIndex);
}

/// The router always defines 5 branches (Home/Map/Report/Alerts/Profile —
/// see app_router.dart) so branch indices stay stable regardless of role;
/// this shell just chooses which subset of tabs to *show*. Report is
/// Field-Officer-only per the implementation plan (drivers report through
/// dispatch, not this app) — app_router.dart's redirect is the real guard
/// for someone navigating there directly, this is just the UI.
const _allTabs = [
  _TabDef(Icons.home_rounded, 'Home', 0),
  _TabDef(Icons.map_rounded, 'Map', 1),
  _TabDef(Icons.add_circle_rounded, 'Report', 2),
  _TabDef(Icons.notifications_rounded, 'Alerts', 3),
  _TabDef(Icons.person_rounded, 'Profile', 4),
];

class HomeShell extends ConsumerWidget {
  final StatefulNavigationShell navigationShell;

  const HomeShell({super.key, required this.navigationShell});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final isFieldOfficer = auth is AuthLoggedIn && auth.user.role.isFieldOfficer;
    final unread = ref.watch(unreadNotificationCountProvider);

    final tabs = isFieldOfficer ? _allTabs : _allTabs.where((t) => t.label != 'Report').toList();

    return Scaffold(
      extendBody: true,
      body: navigationShell,
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.fromLTRB(16, 0, 16, 12),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(28),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 24, sigmaY: 24),
            child: Container(
              height: 66,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.82),
                borderRadius: BorderRadius.circular(28),
                border: Border.all(color: Colors.white.withValues(alpha: 0.9)),
                boxShadow: [
                  BoxShadow(color: Colors.black.withValues(alpha: 0.08), blurRadius: 28, offset: const Offset(0, 10)),
                ],
              ),
              child: Row(
                children: tabs.map((tab) {
                  final selected = tab.branchIndex == navigationShell.currentIndex;
                  return Expanded(
                    child: _NavTapTarget(
                      icon: tab.icon,
                      label: tab.label,
                      selected: selected,
                      badgeCount: tab.label == 'Alerts' ? unread : 0,
                      onTap: () {
                        if (!selected) HapticFeedback.selectionClick();
                        navigationShell.goBranch(
                          tab.branchIndex,
                          initialLocation: tab.branchIndex == navigationShell.currentIndex,
                        );
                      },
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _NavTapTarget extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool selected;
  final int badgeCount;
  final VoidCallback onTap;

  const _NavTapTarget({
    required this.icon,
    required this.label,
    required this.selected,
    required this.onTap,
    this.badgeCount = 0,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      customBorder: const StadiumBorder(),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 260),
              curve: Curves.easeOutBack,
              padding: EdgeInsets.symmetric(horizontal: selected ? 14 : 9, vertical: 6),
              decoration: BoxDecoration(
                gradient: selected ? AppColors.brandGradient : null,
                borderRadius: BorderRadius.circular(999),
                boxShadow: selected
                    ? [BoxShadow(color: AppColors.teal500.withValues(alpha: 0.35), blurRadius: 12, offset: const Offset(0, 4))]
                    : null,
              ),
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Icon(icon, color: selected ? Colors.white : AppColors.neutral400, size: 21),
                  if (badgeCount > 0)
                    Positioned(
                      right: -6,
                      top: -4,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                        constraints: const BoxConstraints(minWidth: 15),
                        decoration: BoxDecoration(
                          color: AppColors.confirmed,
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 1.5),
                        ),
                        child: Text(
                          badgeCount > 9 ? '9+' : '$badgeCount',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.white, fontSize: 8.5, fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 3),
            AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 180),
              style: TextStyle(
                color: selected ? AppColors.teal600 : AppColors.neutral400,
                fontSize: 10,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
              ),
              child: Text(label),
            ),
          ],
        ),
      ),
    );
  }
}
