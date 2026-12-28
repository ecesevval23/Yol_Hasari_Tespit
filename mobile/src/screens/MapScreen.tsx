import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Marker, Region } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import {
  DAMAGE_CLASS_LIST,
  DAMAGE_CLASSES,
  DamageClassCode,
  DamageRecord,
} from '../types/damage';
import { captureCurrentLocation, formatCoordinates } from '../services/locationHelper';
import { exportRecordsAsPdf } from '../services/reportExport';
import { DAMAGE_TRANSLATIONS, Language, STRINGS } from '../i18n/translations';

interface Props {
  records: DamageRecord[];
  lang: Language;
  onPressNewScan: () => void;
}

const DEFAULT_REGION: Region = {
  latitude: 38.6748,
  longitude: 39.2225,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

export const MapScreen: React.FC<Props> = ({ records, lang, onPressNewScan }) => {
  const t = STRINGS[lang].map;
  const dmgNames = DAMAGE_TRANSLATIONS[lang];
  const mapRef = useRef<MapView | null>(null);
  const [filterCode, setFilterCode] = useState<DamageClassCode | 'ALL'>('ALL');
  const [selectedRecord, setSelectedRecord] = useState<DamageRecord | null>(null);

  const geoRecords = useMemo(() => {
    return records.filter((rec) => {
      if (!rec.location) return false;
      if (filterCode === 'ALL') return true;
      return rec.detections.some(
        (d) => d.status !== 'rejected' && d.finalClassCode === filterCode
      );
    });
  }, [records, filterCode]);

  useEffect(() => {
    if (geoRecords.length > 0) return;
    (async () => {
      const res = await captureCurrentLocation();
      if (res.location && mapRef.current) {
        mapRef.current.animateToRegion(
          {
            latitude: res.location.latitude,
            longitude: res.location.longitude,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          },
          500
        );
      }
    })();
  }, [geoRecords.length]);

  const initialRegion: Region = useMemo(() => {
    const first = geoRecords[0]?.location;
    if (!first) return DEFAULT_REGION;
    return {
      latitude: first.latitude,
      longitude: first.longitude,
      latitudeDelta: 0.03,
      longitudeDelta: 0.03,
    };
  }, [geoRecords]);

  const getPinColor = (rec: DamageRecord): string => {
    const firstActive = rec.detections.find((d) => d.status !== 'rejected');
    if (!firstActive) return '#16A34A';
    return DAMAGE_CLASSES[firstActive.finalClassCode].color;
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterBar}
        contentContainerStyle={styles.filterContent}
      >
        <TouchableOpacity
          style={[styles.chip, filterCode === 'ALL' && styles.chipActive]}
          onPress={() => setFilterCode('ALL')}
        >
          <Text
            style={[styles.chipText, filterCode === 'ALL' && styles.chipTextActive]}
          >
            {t.all} ({records.filter((r) => r.location).length})
          </Text>
        </TouchableOpacity>
        {DAMAGE_CLASS_LIST.map((cls) => (
          <TouchableOpacity
            key={cls.code}
            style={[
              styles.chip,
              filterCode === cls.code && {
                backgroundColor: cls.color,
                borderColor: cls.color,
              },
            ]}
            onPress={() => setFilterCode(cls.code)}
          >
            <Text
              style={[
                styles.chipText,
                filterCode === cls.code && styles.chipTextActive,
              ]}
            >
              {dmgNames[cls.code].name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={initialRegion}
        showsUserLocation
        showsMyLocationButton
      >
        {geoRecords.map((rec) => {
          const active = rec.detections.filter((d) => d.status !== 'rejected');
          const title =
            active.length > 0
              ? active.map((d) => dmgNames[d.finalClassCode].name).join(', ')
              : t.noApprovedDamage;

          return (
            <Marker
              key={rec.id}
              coordinate={{
                latitude: rec.location!.latitude,
                longitude: rec.location!.longitude,
              }}
              pinColor={getPinColor(rec)}
              title={title}
              description={new Date(rec.createdAt).toLocaleString(
                lang === 'tr' ? 'tr-TR' : 'en-US'
              )}
              onPress={() => setSelectedRecord(rec)}
            />
          );
        })}
      </MapView>

      {!selectedRecord && (
        <TouchableOpacity
          style={styles.fab}
          activeOpacity={0.85}
          onPress={onPressNewScan}
        >
          <Ionicons name="camera" size={22} color="#FFFFFF" />
          <Text style={styles.fabText}>
            {geoRecords.length === 0 ? t.firstDamageBtn : t.newScanBtn}
          </Text>
        </TouchableOpacity>
      )}

      {selectedRecord && (
        <View style={styles.detailCard}>
          <Image
            source={{ uri: selectedRecord.imageUri }}
            style={styles.thumb}
            resizeMode="cover"
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.detailTitle} numberOfLines={2}>
              {selectedRecord.detections
                .filter((d) => d.status !== 'rejected')
                .map((d) => dmgNames[d.finalClassCode].name)
                .join(', ') || t.noApprovedDamage}
            </Text>
            <Text style={styles.detailSub}>
              {formatCoordinates(selectedRecord.location, STRINGS[lang].analyze.noLocation)}
            </Text>
            <Text style={styles.detailSub}>
              {new Date(selectedRecord.createdAt).toLocaleString(
                lang === 'tr' ? 'tr-TR' : 'en-US'
              )}
            </Text>
          </View>
          <View style={{ gap: 8 }}>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => exportRecordsAsPdf([selectedRecord])}
            >
              <Ionicons name="share-outline" size={20} color="#1D4ED8" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={() => setSelectedRecord(null)}
            >
              <Ionicons name="close" size={20} color="#64748B" />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  filterBar: {
    maxHeight: 58,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterContent: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  chipActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#334155' },
  chipTextActive: { color: '#FFFFFF' },
  map: { flex: 1 },
  fab: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 28,
    elevation: 5,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  fabText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  detailCard: {
    position: 'absolute',
    bottom: 16,
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 16,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
  },
  thumb: { width: 76, height: 76, borderRadius: 12, backgroundColor: '#E2E8F0' },
  detailTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  detailSub: { fontSize: 13, color: '#64748B' },
  iconBtn: {
    padding: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    alignItems: 'center',
  },
});
