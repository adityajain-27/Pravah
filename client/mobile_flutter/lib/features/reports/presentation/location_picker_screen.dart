import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import '../../map/presentation/map_styles.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/widgets/gradient_button.dart';

/// Result of a manual pin drop: the reporter picked this point deliberately,
/// it did not come from the device's own GPS fix, so the caller should not
/// attach a device gps_accuracy_m to it (see field-report.validation.js —
/// omitting gps_accuracy_m is exactly how the server tells "device fix" from
/// "hand-placed pin" apart, and the AI pipeline values the latter a little
/// more cautiously; that's expected, not a bug to route around).
class PickedLocation {
  final double lat;
  final double lon;
  const PickedLocation({required this.lat, required this.lon});
}

/// "Report while sitting in Mathura, about a landslide near Tawang" — this
/// screen is that flow. A driver, a control-room operator, or anyone relaying
/// a disaster secondhand can drop a pin at the real incident site instead of
/// being locked to wherever their phone's GPS currently says they are.
class LocationPickerScreen extends StatefulWidget {
  final LatLng initialCenter;
  const LocationPickerScreen({super.key, required this.initialCenter});

  @override
  State<LocationPickerScreen> createState() => _LocationPickerScreenState();
}

class _LocationPickerScreenState extends State<LocationPickerScreen> {
  late final _mapController = MapController();
  late LatLng _center = widget.initialCenter;
  bool _locating = false;
  MapStyle _style = MapStyle.light;

  Future<void> _useMyLocation() async {
    setState(() => _locating = true);
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      final ok = enabled &&
          permission != LocationPermission.denied &&
          permission != LocationPermission.deniedForever;
      if (!ok) return;

      final pos = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
      final target = LatLng(pos.latitude, pos.longitude);
      _mapController.move(target, 15);
      setState(() => _center = target);
    } catch (_) {
      // Silently ignored — the pin just stays where it was; the reporter
      // can still place it by hand.
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Pin the location'),
        actions: [
          IconButton(
            tooltip: 'Use my current location',
            icon: _locating
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.neutral600),
                  )
                : const Icon(Icons.my_location_rounded),
            onPressed: _locating ? null : _useMyLocation,
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            width: double.infinity,
            color: AppColors.teal50,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Text(
              "Drag the map so the pin sits on the incident's real location — it doesn't need to be where you're standing.",
              style: TextStyle(fontSize: 12, color: AppColors.teal700, fontWeight: FontWeight.w600),
            ),
          ),
          Expanded(
            child: Stack(
              alignment: Alignment.center,
              children: [
                FlutterMap(
                  mapController: _mapController,
                  options: MapOptions(
                    initialCenter: _center,
                    initialZoom: 13,
                    minZoom: 3,
                    maxZoom: 18,
                    interactionOptions: const InteractionOptions(flags: InteractiveFlag.all & ~InteractiveFlag.rotate),
                    onPositionChanged: (camera, hasGesture) {
                      if (hasGesture) setState(() => _center = camera.center);
                    },
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: _style.url,
                      subdomains: _style.subdomains,
                      maxNativeZoom: _style.maxNativeZoom,
                      userAgentPackageName: 'com.example.pravaah',
                    ),
                    ...buildStyleOverlays(_style),
                  ],
                ),
                Positioned(
                  right: 12,
                  top: 12,
                  child: Material(
                    color: Colors.white,
                    elevation: 3,
                    shape: const CircleBorder(),
                    child: IconButton(
                      tooltip: 'Satellite / street view',
                      icon: Icon(_style == MapStyle.satellite ? Icons.map_rounded : Icons.satellite_alt_rounded),
                      onPressed: () => setState(() {
                        _style = _style == MapStyle.satellite ? MapStyle.light : MapStyle.satellite;
                      }),
                    ),
                  ),
                ),
                // Pin stays visually fixed at the map's center while the map
                // moves underneath it — the classic "drop pin" interaction —
                // so _center is always exactly what the marker points at.
                IgnorePointer(
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 36),
                    child: Icon(Icons.location_on_rounded, color: AppColors.confirmed, size: 44),
                  ),
                ),
              ],
            ),
          ),
          Material(
            color: Colors.white,
            elevation: 12,
            child: SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Selected: ${_center.latitude.toStringAsFixed(5)}, ${_center.longitude.toStringAsFixed(5)}',
                      style: const TextStyle(fontSize: 12.5, color: AppColors.neutral600, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 12),
                    GradientButton(
                      onPressed: () {
                        HapticFeedback.mediumImpact();
                        Navigator.of(context).pop(
                          PickedLocation(lat: _center.latitude, lon: _center.longitude),
                        );
                      },
                      child: const Text('Confirm this location'),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
