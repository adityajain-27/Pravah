import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import '../../../core/config/env.dart';

/// Free raster tile sources.
enum MapStyle {
  dark(
    'Night',
    Icons.dark_mode_rounded,
    'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${Env.cartoKey}',
    <String>[],
    20,
    '© OpenStreetMap contributors © CARTO',
  ),
  light(
    'Streets',
    Icons.map_rounded,
    'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${Env.cartoKey}',
    <String>[],
    20,
    '© OpenStreetMap contributors © CARTO',
  ),
  satellite(
    'Satellite',
    Icons.satellite_alt_rounded,
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    <String>[],
    18,
    'Imagery & labels © Esri',
    // Transparent label layers drawn ON TOP of the photo tiles: road names
    // first, then place / boundary names.
    overlays: <String>[
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    ],
  ),

  terrain(
    'Terrain',
    Icons.terrain_rounded,
    'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    ['a', 'b', 'c'],
    17,
    '© OpenStreetMap contributors, SRTM | © OpenTopoMap',
  );

  final String label;
  final IconData icon;
  final String url;
  final List<String> subdomains;
  final int maxNativeZoom;
  final String attribution;
  final List<String> overlays;

  const MapStyle(
    this.label,
    this.icon,
    this.url,
    this.subdomains,
    this.maxNativeZoom,
    this.attribution, {
    this.overlays = const <String>[],
  });
}

/// Extra transparent layers (labels) a style needs on top of its base
/// tiles. Empty for styles whose tiles already contain labels.
List<Widget> buildStyleOverlays(MapStyle style) => [
      for (final url in style.overlays)
        TileLayer(
          urlTemplate: url,
          maxNativeZoom: 17,
          userAgentPackageName: 'com.example.pravaah',
        ),
    ];