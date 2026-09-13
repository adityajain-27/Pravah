import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Alert, ActivityIndicator, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, typography } from '../../src/theme';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { submitFieldReport, uploadReportPhoto } from '../../src/services/fieldReportService';

const DISRUPTION_TYPES = [
  { id: 'landslide', label: 'Landslide', icon: '⛰️' },
  { id: 'flood', label: 'Flood', icon: '🌊' },
  { id: 'road_damage', label: 'Road Damage', icon: '🛣️' },
  { id: 'bridge_damage', label: 'Bridge Damage', icon: '🌉' },
  { id: 'congestion', label: 'Congestion', icon: '🚗' },
];

const SEVERITIES = [
  { id: 'low', label: 'Low', color: colors.green },
  { id: 'medium', label: 'Medium', color: colors.blue },
  { id: 'high', label: 'High', color: colors.orange },
  { id: 'critical', label: 'Critical', color: colors.red },
];

export default function OfficerReportScreen() {
  const insets = useSafeAreaInsets();
  
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoMime, setPhotoMime] = useState<string | undefined>(undefined);
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [type, setType] = useState<any>('landslide');
  const [severity, setSeverity] = useState<any>('medium');
  const [note, setNote] = useState('');
  
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Submit is now two network calls (photo PUT, then the report), so the
  // button says which one is in flight instead of spinning silently.
  const [uploadStage, setUploadStage] = useState<string | null>(null);

  React.useEffect(() => {
    getLocation();
  }, []);

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Denied', 'Camera permission is required to take photos.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      // MediaTypeOptions.Images is deprecated in expo-image-picker on
      // SDK 57 — the replacement is an array of MediaType strings.
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.5,
    });
    if (!result.canceled) {
      setPhoto(result.assets[0].uri);
      setPhotoMime(result.assets[0].mimeType);
    }
  };

  const getLocation = async () => {
    setIsGettingLocation(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required.');
        setIsGettingLocation(false);
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLocation(loc);
    } catch (e) {
      Alert.alert('Error', 'Failed to get location.');
    } finally {
      setIsGettingLocation(false);
    }
  };

  const handleSubmit = async () => {
    if (!photo) {
      Alert.alert('Required', 'Please capture a photo evidence.');
      return;
    }
    if (!location) {
      Alert.alert('Required', 'Please get your current GPS location.');
      return;
    }

    setIsSubmitting(true);
    try {
      // Upload the photo to R2 first and submit the storage key it returns.
      // Sending the local file:// URI (what this did before) stored a path
      // that only resolved on this phone, so the dashboard had no image.
      setUploadStage('Uploading photo…');
      const photoKey = await uploadReportPhoto(photo, photoMime);

      setUploadStage('Submitting report…');
      const result = await submitFieldReport({
        lat: location.coords.latitude,
        lon: location.coords.longitude,
        gps_accuracy_m: location.coords.accuracy || 10,
        type,
        severity,
        note: note.trim(),
        photo_keys: [photoKey],
      });

      if (result.status === 'confirmed') {
        Alert.alert('Success ✅', result.message);
      } else {
        Alert.alert('Submitted ⏳', result.message);
      }

      // Reset form
      setPhoto(null);
      setPhotoMime(undefined);
      setLocation(null);
      setNote('');
      setType('landslide');
      setSeverity('medium');
    } catch (e: any) {
      Alert.alert(
        'Error',
        e?.response?.data?.error?.message || e?.message || 'Failed to submit report',
      );
    } finally {
      setIsSubmitting(false);
      setUploadStage(null);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Add Field Disruption</Text>
      </View>
      
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Photo Section */}
        <TouchableOpacity style={styles.photoContainer} onPress={takePhoto} activeOpacity={0.8}>
          {photo ? (
            <View style={styles.photoPreview}>
              <Image source={{ uri: photo }} style={styles.capturedImage} />
              <View style={styles.photoOverlay}>
                <Text style={styles.retakeText}>Tap to retake</Text>
              </View>
            </View>
          ) : (
            <View style={styles.photoEmpty}>
              <Text style={styles.photoIcon}>📷</Text>
              <Text style={styles.photoText}>Tap to Capture Evidence</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Location Section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>GPS Location</Text>
          <TouchableOpacity style={styles.locBtn} onPress={getLocation} disabled={isGettingLocation}>
            {isGettingLocation ? (
              <ActivityIndicator color={colors.charcoal} />
            ) : location ? (
              <Text style={styles.locSuccess}>📍 {location.coords.latitude.toFixed(4)}, {location.coords.longitude.toFixed(4)} ✓</Text>
            ) : (
              <Text style={styles.locText}>📍 Get Current Location</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Type Selection */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Disruption Type</Text>
          <View style={styles.typeGrid}>
            {DISRUPTION_TYPES.map((t) => (
              <TouchableOpacity
                key={t.id}
                style={[styles.typeBtn, type === t.id && styles.typeBtnActive]}
                onPress={() => setType(t.id)}
              >
                <Text style={styles.typeIcon}>{t.icon}</Text>
                <Text style={[styles.typeLabel, type === t.id && styles.typeLabelActive]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Severity Selection */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Severity</Text>
          <View style={styles.sevRow}>
            {SEVERITIES.map((s) => (
              <TouchableOpacity
                key={s.id}
                style={[
                  styles.sevBtn,
                  severity === s.id && { backgroundColor: s.color, borderColor: s.color }
                ]}
                onPress={() => setSeverity(s.id)}
              >
                <Text style={[styles.sevLabel, severity === s.id && { color: '#FFF' }]}>{s.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Notes */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Additional Notes (Optional)</Text>
          <TextInput
            style={styles.input}
            multiline
            numberOfLines={3}
            placeholder="Describe the situation..."
            placeholderTextColor={colors.textTertiary}
            value={note}
            onChangeText={setNote}
          />
        </View>

        <TouchableOpacity 
          style={[styles.submitBtn, isSubmitting && { opacity: 0.7 }]} 
          onPress={handleSubmit}
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <View style={styles.submitBusy}>
              <ActivityIndicator color="#FFF" />
              {uploadStage && <Text style={styles.submitText}>{uploadStage}</Text>}
            </View>
          ) : (
            <Text style={styles.submitText}>Validate & Submit →</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingVertical: 16 },
  title: { ...typography.h1, color: colors.textPrimary },
  scroll: { padding: 20, paddingBottom: 40, gap: 16 },
  photoContainer: {
    height: 160,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoEmpty: { alignItems: 'center' },
  photoIcon: { fontSize: 32, marginBottom: 8 },
  photoText: { ...typography.caption, color: colors.textSecondary },
  photoPreview: { alignItems: 'center', width: '100%', height: '100%', justifyContent: 'center', borderRadius: radius.lg, overflow: 'hidden' },
  capturedImage: { width: '100%', height: '100%', resizeMode: 'cover' },
  photoOverlay: { position: 'absolute', bottom: 12, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  retakeText: { ...typography.caption, color: '#FFF' },
  card: { backgroundColor: colors.card, padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
  sectionTitle: { ...typography.label, color: colors.textSecondary, marginBottom: 12 },
  locBtn: { backgroundColor: colors.bg, padding: 14, borderRadius: radius.md, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  locText: { ...typography.pill, color: colors.charcoal },
  locSuccess: { ...typography.pill, color: colors.green },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  typeBtn: { backgroundColor: colors.bg, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 6 },
  typeBtnActive: { backgroundColor: colors.lavenderMuted, borderColor: colors.lavender },
  typeIcon: { fontSize: 16 },
  typeLabel: { ...typography.caption, color: colors.textSecondary },
  typeLabelActive: { color: colors.charcoal },
  sevRow: { flexDirection: 'row', gap: 8 },
  sevBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  sevLabel: { ...typography.caption, color: colors.textSecondary },
  input: { backgroundColor: colors.bg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, minHeight: 80, textAlignVertical: 'top', color: colors.textPrimary },
  submitBtn: { backgroundColor: colors.charcoal, paddingVertical: 18, borderRadius: radius.lg, alignItems: 'center', marginTop: 8, ...shadows.button },
  submitBusy: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  submitText: { ...typography.pill, color: colors.textOnDark, fontSize: 16 },
});
