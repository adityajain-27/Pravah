import 'package:flutter/material.dart';

/// Free raster tile sources.
enum MapStyle {
  dark(
  'Night',
  Icons.dark_mode_rounded,
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  <String>[],
  19,
  '© OpenStreetMap contributors',
  ),
  light(
  'Streets',
  Icons.map_rounded,
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  <String>[],
  19,
  '© OpenStreetMap contributors',
  ),
  satellite(
    'Satellite',
    Icons.satellite_alt_rounded,
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    <String>[],
    18,
    'Imagery © Esri',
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

  const MapStyle(
    this.label,
    this.icon,
    this.url,
    this.subdomains,
    this.maxNativeZoom,
    this.attribution,
  );
}