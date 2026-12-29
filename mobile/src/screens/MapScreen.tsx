import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import {
  DAMAGE_CLASS_LIST,
  DAMAGE_CLASSES,
  DamageClassCode,
  DamageRecord,
  GeoLocation,
} from '../types/damage';
import { captureCurrentLocation, formatCoordinates } from '../services/locationHelper';
import { shareRecordsSummary } from '../services/reportExport';
import { DAMAGE_TRANSLATIONS, Language, STRINGS } from '../i18n/translations';
import { PhotoViewerModal } from '../components/PhotoViewerModal';

interface Props {
  records: DamageRecord[];
  lang: Language;
  onPressNewScan: () => void;
}

const ELAZIG_CENTER = { lat: 38.6748, lng: 39.2225 };

export const MapScreen: React.FC<Props> = ({ records, lang, onPressNewScan }) => {
  const t = STRINGS[lang].map;
  const dmgNames = DAMAGE_TRANSLATIONS[lang];

  const [filterCode, setFilterCode] = useState<DamageClassCode | 'ALL'>('ALL');
  const [selectedRecord, setSelectedRecord] = useState<DamageRecord | null>(null);
  const [viewerRecord, setViewerRecord] = useState<DamageRecord | null>(null);
  const [userLoc, setUserLoc] = useState<GeoLocation | null>(null);

  useEffect(() => {
    (async () => {
      const res = await captureCurrentLocation();
      if (res.location) setUserLoc(res.location);
    })();
  }, []);

  const geoRecords = useMemo(() => {
    return records.filter((rec) => {
      if (!rec.location) return false;
      if (filterCode === 'ALL') return true;
      return rec.detections.some(
        (d) => d.status !== 'rejected' && d.finalClassCode === filterCode
      );
    });
  }, [records, filterCode]);

  const mapHtml = useMemo(() => {
    const center = geoRecords[0]?.location
      ? { lat: geoRecords[0].location.latitude, lng: geoRecords[0].location.longitude }
      : userLoc
      ? { lat: userLoc.latitude, lng: userLoc.longitude }
      : ELAZIG_CENTER;

    const markersData = geoRecords.map((rec) => {
      const active = rec.detections.filter((d) => d.status !== 'rejected');
      const firstActive = active[0];
      const color = firstActive
        ? DAMAGE_CLASSES[firstActive.finalClassCode].color
        : '#16A34A';
      const label =
        active.length > 0
          ? active.map((d) => dmgNames[d.finalClassCode].name).join(', ')
          : t.noApprovedDamage;
      return {
        id: rec.id,
        lat: rec.location!.latitude,
        lng: rec.location!.longitude,
        color,
        label,
      };
    });

    const userDot = userLoc
      ? { lat: userLoc.latitude, lng: userLoc.longitude }
      : null;

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #E2E8F0; }
    .pin {
      width: 22px; height: 22px; border-radius: 50%;
      border: 3px solid #FFFFFF; box-shadow: 0 2px 6px rgba(0,0,0,0.35);
    }
    .user-dot {
      width: 16px; height: 16px; border-radius: 50%;
      background: #2563EB; border: 3px solid #FFFFFF;
      box-shadow: 0 0 0 6px rgba(37,99,235,0.25);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: true }).setView([${center.lat}, ${center.lng}], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    var userDot = ${JSON.stringify(userDot)};
    if (userDot) {
      var uIcon = L.divIcon({ className: '', html: '<div class="user-dot"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
      L.marker([userDot.lat, userDot.lng], { icon: uIcon }).addTo(map);
    }

    var markers = ${JSON.stringify(markersData)};
    markers.forEach(function(m) {
      var icon = L.divIcon({
        className: '',
        html: '<div class="pin" style="background:' + m.color + '"></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      var mk = L.marker([m.lat, m.lng], { icon: icon }).addTo(map);
      mk.on('click', function() {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', id: m.id }));
        }
      });
    });
  </script>
</body>
</html>`;
  }, [geoRecords, userLoc, dmgNames, t.noApprovedDamage]);

  const handleWebViewMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data?.type === 'select' && data?.id) {
        const found = records.find((r) => r.id === data.id) ?? null;
        setSelectedRecord(found);
      }
    } catch {
      // Ignore malformed message
    }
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

      <WebView
        style={styles.map}
        originWhitelist={['*']}
        source={{ html: mapHtml }}
        onMessage={handleWebViewMessage}
        javaScriptEnabled
        domStorageEnabled
      />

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
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => setViewerRecord(selectedRecord)}
          >
            <Image
              source={{ uri: selectedRecord.imageUri }}
              style={styles.thumb}
              resizeMode="cover"
            />
          </TouchableOpacity>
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
              onPress={() => shareRecordsSummary([selectedRecord])}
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

      <PhotoViewerModal
        record={viewerRecord}
        lang={lang}
        onClose={() => setViewerRecord(null)}
      />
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
