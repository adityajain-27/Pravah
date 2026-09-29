import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';

/// Latest RainViewer radar frame as a tile overlay. Best at low-to-mid
/// zoom (radar tiles are coarse); fails silently (renders nothing) if
/// the free API is unavailable — never blocks the base map.
class RainRadarLayer extends StatefulWidget {
  const RainRadarLayer({super.key});

  @override
  State<RainRadarLayer> createState() => _RainRadarLayerState();
}

class _RainRadarLayerState extends State<RainRadarLayer> {
  String? _template;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final r = await Dio().get('https://api.rainviewer.com/public/weather-maps.json');
      final host = r.data['host'] as String;
      final past = (r.data['radar']['past'] as List);
      final path = past.last['path'] as String;
      if (mounted) setState(() => _template = '$host$path/256/{z}/{x}/{y}/2/1_1.png');
    } catch (_) {
      // stays null — no overlay, no crash
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_template == null) return const SizedBox.shrink();
    return Opacity(
      opacity: 0.7,
      child: TileLayer(
        urlTemplate: _template!,
        maxNativeZoom: 7,
        userAgentPackageName: 'com.developeradi001.pravah',
      ),
    );
  }
}