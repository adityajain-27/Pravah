import 'package:flutter/material.dart';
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