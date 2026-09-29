import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:latlong2/latlong.dart';

class WeatherNow {
  final double tempC;
  final double windKmh;
  final double precipMm;
  final int code;
  final bool isDay;
  final double? elevationM;
  final DateTime? sunset;

  const WeatherNow({
    required this.tempC,
    required this.windKmh,
    required this.precipMm,
    required this.code,
    required this.isDay,
    this.elevationM,
    this.sunset,
  });

  /// WMO weather codes: 51-67 drizzle/rain, 80-82 showers, 95+ storms.
  bool get isRaining =>
      precipMm > 0.05 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;

  String get label {
    if (code == 0) return 'Clear';
    if (code == 1) return 'Mostly clear';
    if (code == 2) return 'Partly cloudy';
    if (code == 3) return 'Overcast';
    if (code == 45 || code == 48) return 'Fog';
    if (code >= 51 && code <= 57) return 'Drizzle';
    if (code >= 61 && code <= 67) return 'Rain';
    if (code >= 71 && code <= 77) return 'Snow';
    if (code >= 80 && code <= 82) return 'Showers';
    if (code == 85 || code == 86) return 'Snow showers';
    if (code >= 95) return 'Thunderstorm';
    return 'Cloudy';
  }

  IconData get icon {
    if (isRaining) return code >= 95 ? Icons.thunderstorm_rounded : Icons.water_drop_rounded;
    if (code >= 71 && code <= 77) return Icons.ac_unit_rounded;
    if (code == 0 || code == 1) return isDay ? Icons.wb_sunny_rounded : Icons.nightlight_round;
    return Icons.cloud_rounded;
  }
}

/// Open-Meteo (free, no key needed; CC-BY attribution required — the
/// free tier is for non-commercial/low-volume use, a production
/// rollout with real traffic should move to their paid plan).
class WeatherRepository {
  final _dio = Dio(BaseOptions(connectTimeout: const Duration(seconds: 10), receiveTimeout: const Duration(seconds: 10)));

  Future<WeatherNow> fetch(LatLng p) async {
    final res = await _dio.get('https://api.open-meteo.com/v1/forecast', queryParameters: {
      'latitude': p.latitude,
      'longitude': p.longitude,
      'current': 'temperature_2m,precipitation,weather_code,wind_speed_10m,is_day',
      'daily': 'sunset',
      'timezone': 'auto',
      'forecast_days': 1,
    });
    final j = res.data as Map<String, dynamic>;
    final c = j['current'] as Map<String, dynamic>;
    DateTime? sunset;
    try {
      final list = (j['daily'] as Map<String, dynamic>)['sunset'] as List;
      sunset = DateTime.parse(list.first as String);
    } catch (_) {
      // sunset stays null — insight card just won't show that entry
    }
    return WeatherNow(
      tempC: (c['temperature_2m'] as num).toDouble(),
      windKmh: (c['wind_speed_10m'] as num).toDouble(),
      precipMm: (c['precipitation'] as num?)?.toDouble() ?? 0,
      code: (c['weather_code'] as num).toInt(),
      isDay: (c['is_day'] as num) == 1,
      elevationM: (j['elevation'] as num?)?.toDouble(),
      sunset: sunset,
    );
  }
}