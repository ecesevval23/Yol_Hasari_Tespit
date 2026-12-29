import React, { useMemo, useState } from 'react';
import {
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { DAMAGE_CLASSES, DamageRecord } from '../types/damage';
import { DetectionOverlay } from './DetectionOverlay';
import { DAMAGE_TRANSLATIONS, Language, STRINGS } from '../i18n/translations';
import { formatCoordinates } from '../services/locationHelper';

interface Props {
  record: DamageRecord | null;
  lang: Language;
  onClose: () => void;
}

export const PhotoViewerModal: React.FC<Props> = ({ record, lang, onClose }) => {
  const [showBoxes, setShowBoxes] = useState(false);

  const activeDetections = useMemo(
    () => (record ? record.detections.filter((d) => d.status !== 'rejected') : []),
    [record]
  );

  if (!record) return null;

  const dmgNames = DAMAGE_TRANSLATIONS[lang];
  const screenHeight = Dimensions.get('window').height;
  const viewerHeight = Math.max(360, Math.round(screenHeight * 0.62));

  return (
    <Modal
      visible={!!record}
      animationType="fade"
      transparent={false}
      onRequestClose={() => {
        setShowBoxes(false);
        onClose();
      }}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={() => {
              setShowBoxes(false);
              onClose();
            }}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toggleBtn,
              showBoxes && styles.toggleBtnActive,
            ]}
            activeOpacity={0.85}
            onPress={() => setShowBoxes((v) => !v)}
          >
            <Ionicons
              name={showBoxes ? 'eye-off-outline' : 'scan-outline'}
              size={18}
              color="#FFFFFF"
            />
            <Text style={styles.toggleText}>
              {showBoxes
                ? lang === 'tr'
                  ? 'Hasarları Gizle'
                  : 'Hide Damages'
                : lang === 'tr'
                ? 'Hasarları Göster'
                : 'Show Damages'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Full-screen Image + Optional Bounding Boxes */}
        <View style={styles.center}>
          <DetectionOverlay
            imageUri={record.imageUri}
            imageWidth={record.imageWidth}
            imageHeight={record.imageHeight}
            detections={showBoxes ? activeDetections : []}
            height={viewerHeight}
          />
        </View>

        {/* Bottom Info Summary */}
        <View style={styles.infoBar}>
          <Text style={styles.dateText}>
            {new Date(record.createdAt).toLocaleString(
              lang === 'tr' ? 'tr-TR' : 'en-US'
            )}
          </Text>
          <Text style={styles.coordText}>
            {formatCoordinates(record.location, STRINGS[lang].analyze.noLocation)}
          </Text>
          <View style={styles.badgeRow}>
            {activeDetections.length === 0 ? (
              <Text style={styles.noDamageText}>
                {STRINGS[lang].records.noDamage}
              </Text>
            ) : (
              activeDetections.map((d) => (
                <View
                  key={d.id}
                  style={[
                    styles.badge,
                    { backgroundColor: DAMAGE_CLASSES[d.finalClassCode].color },
                  ]}
                >
                  <Text style={styles.badgeText}>
                    {d.finalClassCode} {dmgNames[d.finalClassCode].name} (%
                    {Math.round(d.confidence * 100)})
                  </Text>
                </View>
              ))
            )}
          </View>
          {!!record.notes && (
            <Text style={styles.noteText} numberOfLines={2}>
              {record.notes}
            </Text>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0F172A' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  closeBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: '#1D4ED8',
  },
  toggleBtnActive: {
    backgroundColor: '#16A34A',
  },
  toggleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  infoBar: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#1E293B',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    gap: 6,
  },
  dateText: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  coordText: { color: '#94A3B8', fontSize: 13 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  noDamageText: { color: '#94A3B8', fontSize: 13 },
  noteText: { color: '#CBD5E1', fontSize: 13, marginTop: 2 },
});
