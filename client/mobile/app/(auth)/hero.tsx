import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ImageBackground,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { width, height } = Dimensions.get('window');

// Permission card data
const permissions = [
  {
    icon: '📍',
    title: 'Precise Live GPS',
    description: 'For landslide-prone sectors.',
  },
  {
    icon: '🔔',
    title: 'Notifications',
    description: 'High-Priority Alerts'
  },
  {
    icon: '📷',
    title: 'Camera Access',
    description: 'Report Live disruptions',
  },
];

export default function HeroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const handleContinue = () => {
    router.push('/(auth)/language');
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Section with Background Image */}
        <View style={[styles.heroSection, { paddingTop: insets.top }]}>
          <ImageBackground
            source={require('../../assets/heroBG.png')}
            style={styles.heroBackground}
            resizeMode="cover"
          >
            {/* Dark gradient overlay */}
            <LinearGradient
              colors={[
                'rgba(5, 20, 15, 0.4)',
                'rgba(5, 20, 15, 0.55)',
                'rgba(8, 30, 20, 0.85)',
                'rgba(10, 25, 18, 1)',
              ]}
              locations={[0, 0.3, 0.65, 1]}
              style={styles.heroOverlay}
            >
              <View style={styles.heroContent}>
                <Text style={styles.heroTitle}>प्रवाह</Text>
                <Text style={styles.heroSubtitle}>
                  NER LOGISTICS & DISRUPTION NETWORK
                </Text>
              </View>
            </LinearGradient>
          </ImageBackground>
        </View>

        {/* Bottom Section with Permissions */}
        <LinearGradient
          colors={['rgba(10, 25, 18, 1)', '#0A1A12', '#0D1F16']}
          style={styles.bottomSection}
        >
          {/* Permission Cards */}
          <View style={styles.permissionsContainer}>
            {permissions.map((perm, index) => (
              <View key={index} style={styles.permissionCard}>
                <View style={styles.permissionIconContainer}>
                  <Text style={styles.permissionIcon}>{perm.icon}</Text>
                </View>
                <View style={styles.permissionContent}>
                  <View style={styles.permissionHeader}>
                    <Text style={styles.permissionTitle}>{perm.title}</Text>
                  </View>
                  <Text style={styles.permissionDescription}>
                    {perm.description}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          {/* CTA Button */}
          <View style={[styles.ctaContainer, { paddingBottom: insets.bottom + 16 }]}>
            <TouchableOpacity
              onPress={handleContinue}
              activeOpacity={0.85}
              style={styles.ctaButtonWrapper}
            >
              <LinearGradient
                colors={['#0E9B5E', '#0A7B4A', '#07694B']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.ctaButton}
              >
                <Text style={styles.ctaText}>Grant Permissions & Continue →</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </LinearGradient>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A1A12',
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroSection: {
    height: height * 0.48,
    width: '100%',
  },
  heroBackground: {
    flex: 1,
    width: '100%',
  },
  heroOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  heroContent: {
    alignItems: 'center',
    marginTop: -20,
  },
  heroTitle: {
    fontSize: 72,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 4 },
    textShadowRadius: 12,
  },
  heroSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(180, 210, 190, 0.65)',
    textAlign: 'center',
    letterSpacing: 3,
    marginTop: 8,
    textTransform: 'uppercase',
  },
  bottomSection: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  permissionsContainer: {
    gap: 12,
  },
  permissionCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(20, 45, 32, 0.55)',
    borderRadius: 16,
    padding: 16,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(40, 80, 55, 0.35)',
  },
  permissionIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(30, 60, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  permissionIcon: {
    fontSize: 22,
  },
  permissionContent: {
    flex: 1,
  },
  permissionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    flexWrap: 'wrap',
    gap: 8,
  },
  permissionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#E8F5EC',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  permissionDescription: {
    fontSize: 13.5,
    color: 'rgba(180, 210, 190, 0.7)',
    lineHeight: 19,
  },
  ctaContainer: {
    paddingTop: 24,
    paddingHorizontal: 4,
  },
  ctaButtonWrapper: {
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0E9B5E',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  ctaButton: {
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  ctaText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
