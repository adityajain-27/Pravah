import 'package:flutter/material.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/utils/haptics.dart';
import '../../../shared/widgets/app_bottom_sheet.dart';
import '../data/weather_repository.dart';
import 'map_styles.dart';

enum MapMode { auto, day, night, rain, satellite, terrain }

class ResolvedMapTheme {
  final MapStyle style;
  final bool rain;
  final bool dark; // whether UI panels drawn over the map should be dark
  final Color tint;
  final String label;
  final IconData icon;
  const ResolvedMapTheme(this.style, this.rain, this.dark, this.tint, this.label, this.icon);
}

/// Auto mode picks Rain if the live weather at the point in question says
/// it's raining, otherwise Day/Night from the weather API's own is_day
/// flag (falling back to the device clock if weather hasn't loaded yet).
ResolvedMapTheme resolveMapTheme(MapMode mode, WeatherNow? w) {
  var m = mode;
  if (m == MapMode.auto) {
    if (w != null && w.isRaining) {
      m = MapMode.rain;
    } else if (w != null) {
      m = w.isDay ? MapMode.day : MapMode.night;
    } else {
      final h = DateTime.now().hour;
      m = (h >= 6 && h < 18) ? MapMode.day : MapMode.night;
    }
  }
  switch (m) {
    case MapMode.day:
      return const ResolvedMapTheme(MapStyle.light, false, false, Colors.transparent, 'Day', Icons.wb_sunny_rounded);
    case MapMode.rain:
      return const ResolvedMapTheme(MapStyle.dark, true, true, Color(0x263B82F6), 'Rain', Icons.water_drop_rounded);
    case MapMode.satellite:
      return const ResolvedMapTheme(MapStyle.satellite, false, true, Colors.transparent, 'Satellite', Icons.satellite_alt_rounded);
    case MapMode.terrain:
      return const ResolvedMapTheme(MapStyle.terrain, false, false, Colors.transparent, 'Terrain', Icons.terrain_rounded);
    case MapMode.night:
    case MapMode.auto:
      return const ResolvedMapTheme(MapStyle.dark, false, true, Colors.transparent, 'Night', Icons.dark_mode_rounded);
  }
}

Future<void> showMapModeSheet({
  required BuildContext context,
  required MapMode current,
  required WeatherNow? weather,
  required ValueChanged<MapMode> onMode,
  bool? radar,
  ValueChanged<bool>? onRadar,
}) {
  final autoNow = resolveMapTheme(MapMode.auto, weather).label;
  const items = <MapMode, (String, IconData)>{
    MapMode.auto: ('Auto', Icons.auto_mode_rounded),
    MapMode.day: ('Day', Icons.wb_sunny_rounded),
    MapMode.night: ('Night', Icons.dark_mode_rounded),
    MapMode.rain: ('Rain', Icons.water_drop_rounded),
    MapMode.satellite: ('Satellite', Icons.satellite_alt_rounded),
    MapMode.terrain: ('Terrain', Icons.terrain_rounded),
  };
  return AppBottomSheet.show(
    context: context,
    builder: (ctx) => SingleChildScrollView(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 16, 20, 28 + MediaQuery.of(ctx).padding.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Map mode', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 14),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                for (final e in items.entries)
                  GestureDetector(
                    onTap: () {
                      AppHaptics.tap();
                      onMode(e.key);
                      Navigator.pop(ctx);
                    },
                    child: Container(
                      width: (MediaQuery.of(ctx).size.width - 52) / 2,
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(
                        color: e.key == current ? AppColors.teal600.withValues(alpha: 0.12) : AppColors.neutral100,
                        borderRadius: BorderRadius.circular(AppRadius.md),
                        border: Border.all(color: e.key == current ? AppColors.teal600 : Colors.transparent, width: 1.5),
                      ),
                      child: Row(children: [
                        Icon(e.value.$2, size: 20),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(e.value.$1, style: const TextStyle(fontWeight: FontWeight.w700)),
                            if (e.key == MapMode.auto)
                              Text('Now: $autoNow', style: const TextStyle(fontSize: 11, color: AppColors.neutral600)),
                          ]),
                        ),
                      ]),
                    ),
                  ),
              ],
            ),
            if (radar != null && onRadar != null) ...[
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                value: radar,
                onChanged: (v) {
                  onRadar(v);
                  Navigator.pop(ctx);
                },
                title: const Text('Rain radar overlay', style: TextStyle(fontWeight: FontWeight.w700)),
                subtitle: const Text('Live rain radar (RainViewer)', style: TextStyle(fontSize: 12)),
              ),
            ],
          ],
        ),
      ),
    ),
  );
}

class WeatherChip extends StatelessWidget {
  final WeatherNow weather;
  const WeatherChip({super.key, required this.weather});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: 0.45),
          borderRadius: BorderRadius.circular(99),
          border: Border.all(color: Colors.white24),
        ),
        child: Row(children: [
          Icon(weather.icon, size: 14, color: Colors.white),
          const SizedBox(width: 6),
          Text('${weather.tempC.round()}°C · ${weather.label}',
              style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
        ]),
      ),
    );
  }
}