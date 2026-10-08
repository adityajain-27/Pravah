/// Every bundled raster asset the app ships, in one place, so a typo in
/// a path shows up here (and in `flutter analyze`'s asset check) instead
/// of as a silent broken-image icon three screens deep.
class AppImages {
  AppImages._();

  static const brandBanner = 'assets/images/brand-banner.png';
  static const heroValley = 'assets/images/hero-valley.jpg';
  static const heroValleyPoster = 'assets/images/hero-valley-poster.jpg';
  static const heroTruck = 'assets/images/hero-truck.jpg';
  static const heroMobilePoster = 'assets/images/hero-mobile-poster.jpg';
  static const featureBridgeFog = 'assets/images/feature-bridge-fog.jpg';
  static const featureFleet = 'assets/images/feature-fleet.jpg';
  static const featureHairpin = 'assets/images/feature-hairpin.jpg';
  static const featureVillage = 'assets/images/feature-village.jpg';
  static const cardBridge = 'assets/images/card-bridge.jpg';
  static const cardFlood = 'assets/images/card-flood.jpg';
  static const cardLandslide = 'assets/images/card-landslide.jpg';
  static const cardRoadDamage = 'assets/images/card-roaddamage.jpg';
  static const cardDesertPoster = 'assets/images/card-desert-poster.jpg';
  static const mapTerrain = 'assets/images/map-terrain.jpg';

  /// Best-match real photo per the server's actual DISRUPTION_TYPES enum
  /// (incidents.validation.js: landslide, flood, road_damage,
  /// bridge_damage, congestion, road_blockage, traffic_disruption,
  /// other) — used as a small thumbnail on report/alert cards so a
  /// "landslide" or "flood" entry reads as more than a coloured dot.
  /// Falls back to [featureHairpin] (a generic NE-highway shot) for
  /// 'other' or any type this list doesn't recognise yet.
  static String forDisruptionType(String type) {
    switch (type) {
      case 'landslide':
        return cardLandslide;
      case 'flood':
        return cardFlood;
      case 'bridge_damage':
        return cardBridge;
      case 'road_damage':
      case 'road_blockage':
        return cardRoadDamage;
      case 'congestion':
      case 'traffic_disruption':
        return featureFleet;
      default:
        return featureHairpin;
    }
  }
}