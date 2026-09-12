/**
 * Design tokens for the Pravah neo-brutalism / claymorphism UI.
 *
 * Palette: off-white base, pastel accents, charcoal CTAs.
 * Cards:   28px radius, soft directional shadows.
 * Type:    Heavy bold titles (800), light labels (400).
 */

export const colors = {
  // Base
  bg: '#F5F3EF',
  card: '#FFFFFF',
  cardAlt: '#FAF9F6',

  // Pastels
  lavender: '#E8DFF5',
  lavenderMuted: '#F3EEF9',
  peach: '#FFD6C0',
  peachMuted: '#FFF0E8',
  sky: '#C5E4F7',
  skyMuted: '#E8F4FB',
  mint: '#D1EDE4',
  mintMuted: '#EAF7F2',
  lemon: '#FFF3CC',
  lemonMuted: '#FFFAEB',

  // Charcoal / text
  charcoal: '#1C1C1E',
  charcoalSoft: '#2C2C2E',
  textPrimary: '#1C1C1E',
  textSecondary: '#6E6E73',
  textTertiary: '#AEAEB2',
  textOnDark: '#FFFFFF',

  // Status
  green: '#34C759',
  greenMuted: '#E3F8EC',
  red: '#FF3B30',
  redMuted: '#FFE5E3',
  orange: '#FF9500',
  orangeMuted: '#FFF2E0',
  blue: '#007AFF',
  blueMuted: '#E0F0FF',

  // Borders
  border: '#E8E6E1',
  borderLight: '#F0EDE8',
};

export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  card: 28,
  pill: 100,
};

export const shadows = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.07,
    shadowRadius: 20,
    elevation: 4,
  },
  cardLifted: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 28,
    elevation: 8,
  },
  soft: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  button: {
    shadowColor: '#1C1C1E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 6,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const typography = {
  hero: { fontSize: 56, fontWeight: '900' as const, letterSpacing: 1 },
  h1: { fontSize: 32, fontWeight: '800' as const },
  h2: { fontSize: 24, fontWeight: '700' as const },
  h3: { fontSize: 18, fontWeight: '700' as const },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '500' as const },
  label: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 1 },
  pill: { fontSize: 13, fontWeight: '700' as const },
};
