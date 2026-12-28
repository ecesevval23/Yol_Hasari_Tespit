import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  AppSettings,
  DAMAGE_CLASS_LIST,
  DAMAGE_CLASSES,
  DamageClassCode,
  DamageRecord,
  GeoLocation,
  OfflineQueueItem,
  PredictionResponse,
  VerifiedDetection,
} from '../types/damage';
import {
  ApiClientError,
  mockPredictRoadDamage,
  predictRoadDamage,
} from '../services/api';
import { prepareImageForUpload, PreparedImage } from '../services/imageHelper';
import {
  captureCurrentLocation,
  extractLocationFromExif,
  formatCoordinates,
} from '../services/locationHelper';
import { persistImageLocally } from '../services/storage';
import { DetectionOverlay } from '../components/DetectionOverlay';
import { LocationPickerModal } from '../components/LocationPickerModal';
import { DAMAGE_TRANSLATIONS, STRINGS } from '../i18n/translations';

interface PendingReviewPayload {
  queueItemId?: string;
  image: PreparedImage;
  location: GeoLocation | null;
  prediction: PredictionResponse;
  roundTripMs: number;
  isMock: boolean;
}

interface Props {
  settings: AppSettings;
  isOnline: boolean;
  externalReview?: PendingReviewPayload | null;
  onClearExternalReview: () => void;
  onSaveVerifiedRecord: (record: DamageRecord, queueItemId?: string) => Promise<void>;
  onQueueOffline: (item: OfflineQueueItem) => Promise<void>;
}

export const AnalyzeScreen: React.FC<Props> = ({
  settings,
  isOnline,
  externalReview,
  onClearExternalReview,
  onSaveVerifiedRecord,
  onQueueOffline,
}) => {
  const lang = settings.language;
  const t = STRINGS[lang].analyze;
  const dmgNames = DAMAGE_TRANSLATIONS[lang];

  const [image, setImage] = useState<PreparedImage | null>(null);
  const [location, setLocation] = useState<GeoLocation | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [mapPickerVisible, setMapPickerVisible] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [roundTripMs, setRoundTripMs] = useState<number | undefined>(undefined);
  const [isMockResult, setIsMockResult] = useState(false);
  const [detections, setDetections] = useState<VerifiedDetection[]>([]);
  const [selectedDetId, setSelectedDetId] = useState<string | null>(null);
  const [correctingDetId, setCorrectingDetId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [activeQueueId, setActiveQueueId] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!externalReview) return;
    setImage(externalReview.image);
    setLocation(externalReview.location);
    setPrediction(externalReview.prediction);
    setRoundTripMs(externalReview.roundTripMs);
    setIsMockResult(externalReview.isMock);
    setActiveQueueId(externalReview.queueItemId);
    setDetections(
      externalReview.prediction.detections.map((d, idx) => ({
        id: `det_${Date.now()}_${idx}`,
        originalClassCode: d.class_name,
        originalDamageName: d.damage_name,
        finalClassCode: d.class_name,
        finalDamageName: d.damage_name,
        confidence: d.confidence,
        bbox: d.bbox,
        status: 'pending',
      }))
    );
    setNotes('');
    onClearExternalReview();
  }, [externalReview, onClearExternalReview]);

  const resetAll = () => {
    setImage(null);
    setPrediction(null);
    setDetections([]);
    setSelectedDetId(null);
    setCorrectingDetId(null);
    setRoundTripMs(undefined);
    setIsMockResult(false);
    setActiveQueueId(undefined);
    setNotes('');
  };

  const refreshLocation = async () => {
    setLocLoading(true);
    const res = await captureCurrentLocation();
    setLocation(res.location);
    setLocLoading(false);
  };

  const pickImage = async (source: 'camera' | 'gallery') => {
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        Alert.alert(t.permTitle, source === 'camera' ? t.permCamera : t.permGallery);
        return;
      }

      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.9,
              exif: true,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.9,
              exif: true,
            });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];

      setPrediction(null);
      setDetections([]);
      setSelectedDetId(null);
      setCorrectingDetId(null);

      const prepared = await prepareImageForUpload(
        asset.uri,
        asset.width,
        asset.height
      );
      setImage(prepared);

      // For gallery photos, prefer the photo's embedded EXIF GPS location if present
      if (source === 'gallery') {
        const exifLoc = extractLocationFromExif(
          asset.exif as Record<string, unknown> | null | undefined
        );
        if (exifLoc) {
          setLocation(exifLoc);
          return;
        }
      }
      refreshLocation();
    } catch (err) {
      Alert.alert(
        t.analysisError,
        err instanceof Error ? err.message : 'Error'
      );
    }
  };

  const handleAnalyze = async () => {
    if (!image || analyzing) return;

    if (!settings.mockMode && !isOnline) {
      Alert.alert(t.offlineTitle, t.offlineMsg, [
        { text: t.cancel, style: 'cancel' },
        { text: t.saveOfflineAction, onPress: handleSaveOffline },
      ]);
      return;
    }

    setAnalyzing(true);
    try {
      const { response, roundTripMs: rt } = settings.mockMode
        ? await mockPredictRoadDamage(image.width, image.height)
        : await predictRoadDamage(settings.apiBaseUrl, image.uri, settings.timeoutMs);

      setPrediction(response);
      setRoundTripMs(rt);
      setIsMockResult(settings.mockMode);
      setDetections(
        response.detections.map((d, idx) => ({
          id: `det_${Date.now()}_${idx}`,
          originalClassCode: d.class_name,
          originalDamageName: d.damage_name,
          finalClassCode: d.class_name,
          finalDamageName: d.damage_name,
          confidence: d.confidence,
          bbox: d.bbox,
          status: 'pending',
        }))
      );
    } catch (err) {
      const apiErr = err instanceof ApiClientError ? err : null;
      const message = err instanceof Error ? err.message : t.analysisError;

      if (apiErr?.isNetworkError) {
        Alert.alert(t.connectionError, message, [
          { text: t.ok, style: 'cancel' },
          { text: t.saveOfflineAction, onPress: handleSaveOffline },
        ]);
      } else {
        Alert.alert(t.analysisError, message);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveOffline = async () => {
    if (!image) return;
    const savedUri = await persistImageLocally(image.uri);
    const item: OfflineQueueItem = {
      id: `q_${Date.now()}`,
      imageUri: savedUri,
      imageWidth: image.width,
      imageHeight: image.height,
      createdAt: new Date().toISOString(),
      location,
      status: 'pending',
    };
    await onQueueOffline(item);
    resetAll();
    Alert.alert(t.savedTitle, t.savedOfflineMsg);
  };

  const updateDetectionStatus = (id: string, status: 'approved' | 'rejected') => {
    setDetections((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status } : d))
    );
    if (correctingDetId === id) setCorrectingDetId(null);
  };

  const correctDetectionClass = (id: string, newCode: DamageClassCode) => {
    const cls = DAMAGE_CLASSES[newCode];
    setDetections((prev) =>
      prev.map((d) =>
        d.id === id
          ? {
              ...d,
              finalClassCode: cls.code,
              finalDamageName: cls.name,
              status: 'corrected',
            }
          : d
      )
    );
    setCorrectingDetId(null);
  };

  const approveAllPending = () => {
    setDetections((prev) =>
      prev.map((d) => (d.status === 'pending' ? { ...d, status: 'approved' } : d))
    );
  };

  const handleSaveRecord = async () => {
    if (!image || !prediction || saving) return;

    const pendingCount = detections.filter((d) => d.status === 'pending').length;
    if (pendingCount > 0) {
      Alert.alert(t.pendingTitle, t.pendingMsg, [
        { text: t.ok, style: 'cancel' },
        { text: t.approveAll, onPress: approveAllPending },
      ]);
      return;
    }

    setSaving(true);
    try {
      const persistedUri = await persistImageLocally(image.uri);
      const record: DamageRecord = {
        id: `rec_${Date.now()}`,
        imageUri: persistedUri,
        imageWidth: prediction.image_width || image.width,
        imageHeight: prediction.image_height || image.height,
        createdAt: new Date().toISOString(),
        location,
        model: prediction.model,
        modelVersion: prediction.model_version,
        inferenceTimeMs: prediction.inference_time_ms,
        clientRoundTripMs: roundTripMs,
        isMock: isMockResult,
        detections,
        notes: notes.trim(),
      };

      await onSaveVerifiedRecord(record, activeQueueId);
      resetAll();
      Alert.alert(t.savedTitle, t.savedMsg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {settings.mockMode && (
        <View style={styles.mockPill}>
          <Ionicons name="flask" size={16} color="#B45309" />
          <Text style={styles.mockPillText}>{STRINGS[lang].demoModeBanner}</Text>
        </View>
      )}

      {!image ? (
        <View style={styles.heroCard}>
          <View style={styles.heroIconCircle}>
            <Ionicons name="camera" size={44} color="#1D4ED8" />
          </View>
          <Text style={styles.heroTitle}>{t.heroTitle}</Text>
          <Text style={styles.heroSub}>{t.heroSub}</Text>

          <TouchableOpacity
            style={styles.bigPrimaryBtn}
            activeOpacity={0.85}
            onPress={() => pickImage('camera')}
          >
            <Ionicons name="camera" size={24} color="#FFFFFF" />
            <Text style={styles.bigPrimaryText}>{t.cameraBtn}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bigSecondaryBtn}
            activeOpacity={0.85}
            onPress={() => pickImage('gallery')}
          >
            <Ionicons name="images-outline" size={24} color="#1D4ED8" />
            <Text style={styles.bigSecondaryText}>{t.galleryBtn}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View style={styles.photoCard}>
            <DetectionOverlay
              imageUri={image.uri}
              imageWidth={prediction?.image_width || image.width}
              imageHeight={prediction?.image_height || image.height}
              detections={detections}
              selectedId={selectedDetId}
              onSelectDetection={setSelectedDetId}
              height={320}
            />

            <View style={styles.photoFooter}>
              <TouchableOpacity
                style={styles.gpsChip}
                onPress={refreshLocation}
                disabled={locLoading}
              >
                <Ionicons name="location" size={18} color="#1D4ED8" />
                <Text style={styles.gpsChipText} numberOfLines={1}>
                  {locLoading
                    ? t.gettingLocation
                    : location?.source === 'exif'
                    ? `${t.exifLocationTag}: ${formatCoordinates(location, t.noLocation)}`
                    : location?.source === 'manual'
                    ? `${lang === 'tr' ? 'Seçilen' : 'Picked'}: ${formatCoordinates(location, t.noLocation)}`
                    : formatCoordinates(location, t.noLocation)}
                </Text>
                <Ionicons name="locate" size={18} color="#1D4ED8" />
              </TouchableOpacity>
            </View>

            <View style={styles.photoActionsRow}>
              <TouchableOpacity
                style={[styles.secondarySmallBtn, { flex: 1 }]}
                onPress={() => setMapPickerVisible(true)}
              >
                <Ionicons name="map-outline" size={18} color="#1D4ED8" />
                <Text style={styles.secondarySmallBtnText}>
                  {lang === 'tr' ? 'Haritadan Seç' : 'Pick on Map'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.retakeBtn, { flex: 1, justifyContent: 'center' }]}
                onPress={resetAll}
              >
                <Ionicons name="camera-reverse-outline" size={18} color="#475569" />
                <Text style={styles.retakeText}>
                  {lang === 'tr' ? 'Yeni Fotoğraf' : 'New Photo'}
                </Text>
              </TouchableOpacity>
            </View>

            <LocationPickerModal
              visible={mapPickerVisible}
              initialLocation={location}
              lang={lang}
              onConfirm={(loc) => {
                setLocation(loc);
                setMapPickerVisible(false);
              }}
              onClose={() => setMapPickerVisible(false)}
            />
          </View>

          {!prediction && (
            <View style={styles.actionStack}>
              <TouchableOpacity
                style={[styles.bigPrimaryBtn, analyzing && styles.disabledBtn]}
                activeOpacity={0.85}
                onPress={handleAnalyze}
                disabled={analyzing}
              >
                {analyzing ? (
                  <>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.bigPrimaryText}>{t.analyzing}</Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="scan" size={24} color="#FFFFFF" />
                    <Text style={styles.bigPrimaryText}>{t.detectBtn}</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.subtleBtn}
                onPress={handleSaveOffline}
                disabled={analyzing}
              >
                <Ionicons name="cloud-offline-outline" size={20} color="#475569" />
                <Text style={styles.subtleBtnText}>{t.saveOfflineBtn}</Text>
              </TouchableOpacity>
            </View>
          )}

          {prediction && (
            <View style={styles.resultsSection}>
              <View style={styles.resultsHeader}>
                <Text style={styles.sectionTitle}>
                  {t.detectedTitle} ({detections.length})
                </Text>
                {detections.some((d) => d.status === 'pending') && (
                  <TouchableOpacity onPress={approveAllPending}>
                    <Text style={styles.approveAllText}>{t.approveAll}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {detections.length === 0 ? (
                <View style={styles.noDamageCard}>
                  <Ionicons name="checkmark-circle" size={36} color="#16A34A" />
                  <Text style={styles.noDamageTitle}>{t.noDamageTitle}</Text>
                  <Text style={styles.noDamageSub}>{t.noDamageSub}</Text>
                </View>
              ) : (
                detections.map((det) => {
                  const cls = DAMAGE_CLASSES[det.finalClassCode];
                  const isSelected = selectedDetId === det.id;

                  return (
                    <View
                      key={det.id}
                      style={[
                        styles.detCard,
                        isSelected && { borderColor: cls.color, borderWidth: 2 },
                      ]}
                    >
                      <TouchableOpacity
                        style={styles.detTopRow}
                        onPress={() => setSelectedDetId(det.id)}
                      >
                        <View
                          style={[styles.classPill, { backgroundColor: cls.color }]}
                        >
                          <Text style={styles.classPillText}>{det.finalClassCode}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.detName}>
                            {dmgNames[det.finalClassCode].name}
                          </Text>
                          <Text style={styles.detConfidence}>
                            {t.confidence}: %{Math.round(det.confidence * 100)}
                          </Text>
                        </View>
                        {det.status === 'approved' && (
                          <Ionicons name="checkmark-circle" size={24} color="#16A34A" />
                        )}
                        {det.status === 'corrected' && (
                          <Ionicons name="create" size={24} color="#D97706" />
                        )}
                        {det.status === 'rejected' && (
                          <Ionicons name="close-circle" size={24} color="#DC2626" />
                        )}
                      </TouchableOpacity>

                      <View style={styles.verifyRow}>
                        <TouchableOpacity
                          style={[
                            styles.verifyBtn,
                            det.status === 'approved' && styles.verifyApproved,
                          ]}
                          onPress={() => updateDetectionStatus(det.id, 'approved')}
                        >
                          <Ionicons
                            name="checkmark"
                            size={18}
                            color={det.status === 'approved' ? '#FFF' : '#16A34A'}
                          />
                          <Text
                            style={[
                              styles.verifyBtnText,
                              det.status === 'approved' && styles.verifyBtnTextActive,
                            ]}
                          >
                            {t.approve}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.verifyBtn,
                            det.status === 'corrected' && styles.verifyCorrected,
                          ]}
                          onPress={() =>
                            setCorrectingDetId(
                              correctingDetId === det.id ? null : det.id
                            )
                          }
                        >
                          <Ionicons
                            name="pencil"
                            size={16}
                            color={det.status === 'corrected' ? '#FFF' : '#D97706'}
                          />
                          <Text
                            style={[
                              styles.verifyBtnText,
                              det.status === 'corrected' && styles.verifyBtnTextActive,
                            ]}
                          >
                            {t.edit}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.verifyBtn,
                            det.status === 'rejected' && styles.verifyRejected,
                          ]}
                          onPress={() => updateDetectionStatus(det.id, 'rejected')}
                        >
                          <Ionicons
                            name="close"
                            size={18}
                            color={det.status === 'rejected' ? '#FFF' : '#DC2626'}
                          />
                          <Text
                            style={[
                              styles.verifyBtnText,
                              det.status === 'rejected' && styles.verifyBtnTextActive,
                            ]}
                          >
                            {t.reject}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      {correctingDetId === det.id && (
                        <View style={styles.pickerWrap}>
                          {DAMAGE_CLASS_LIST.map((option) => (
                            <TouchableOpacity
                              key={option.code}
                              style={[
                                styles.pickerChip,
                                { borderColor: option.color },
                                det.finalClassCode === option.code && {
                                  backgroundColor: option.color,
                                },
                              ]}
                              onPress={() => correctDetectionClass(det.id, option.code)}
                            >
                              <Text
                                style={[
                                  styles.pickerChipText,
                                  det.finalClassCode === option.code && {
                                    color: '#FFFFFF',
                                  },
                                ]}
                              >
                                {dmgNames[option.code].name}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })
              )}

              <TextInput
                style={styles.noteInput}
                placeholder={t.notePlaceholder}
                placeholderTextColor="#94A3B8"
                value={notes}
                onChangeText={setNotes}
              />

              <TouchableOpacity
                style={[styles.saveBtn, saving && styles.disabledBtn]}
                activeOpacity={0.85}
                onPress={handleSaveRecord}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="checkmark-done" size={24} color="#FFFFFF" />
                    <Text style={styles.bigPrimaryText}>{t.saveToMap}</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 36, gap: 16 },
  mockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  mockPillText: { color: '#92400E', fontSize: 14, fontWeight: '700' },

  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  heroIconCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  heroSub: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 8,
  },
  bigPrimaryBtn: {
    width: '100%',
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#1D4ED8',
    borderRadius: 16,
  },
  bigPrimaryText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  bigSecondaryBtn: {
    width: '100%',
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderRadius: 16,
  },
  bigSecondaryText: { color: '#1D4ED8', fontSize: 17, fontWeight: '700' },

  photoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  photoFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  gpsChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  gpsChipText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#334155' },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  retakeText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  photoActionsRow: { flexDirection: 'row', gap: 10 },
  secondarySmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
  },
  secondarySmallBtnText: { fontSize: 13, fontWeight: '700', color: '#1D4ED8' },

  actionStack: { gap: 10 },
  subtleBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  subtleBtnText: { fontSize: 14, fontWeight: '600', color: '#475569' },
  disabledBtn: { opacity: 0.6 },

  resultsSection: { gap: 12 },
  resultsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  approveAllText: { fontSize: 15, fontWeight: '700', color: '#1D4ED8' },

  noDamageCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  noDamageTitle: { fontSize: 18, fontWeight: '700', color: '#166534' },
  noDamageSub: { fontSize: 14, color: '#64748B', textAlign: 'center' },

  detCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  detTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  classPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  classPillText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  detName: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  detConfidence: { fontSize: 14, color: '#64748B', marginTop: 2 },

  verifyRow: { flexDirection: 'row', gap: 8 },
  verifyBtn: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  verifyApproved: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  verifyCorrected: { backgroundColor: '#D97706', borderColor: '#D97706' },
  verifyRejected: { backgroundColor: '#DC2626', borderColor: '#DC2626' },
  verifyBtnText: { fontSize: 14, fontWeight: '700', color: '#334155' },
  verifyBtnTextActive: { color: '#FFFFFF' },

  pickerWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickerChip: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
  },
  pickerChipText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },

  noteInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  saveBtn: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#16A34A',
    borderRadius: 16,
  },
});
