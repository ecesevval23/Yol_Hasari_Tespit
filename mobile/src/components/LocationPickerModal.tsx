import React, { useMemo, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { GeoLocation } from '../types/damage';
import { Language } from '../i18n/translations';

interface Props {
  visible: boolean;
  initialLocation: GeoLocation | null;
  lang: Language;
  onConfirm: (location: GeoLocation) => void;
  onClose: () => void;
}

const DEFAULT_CENTER = { lat: 38.6748, lng: 39.2225 };

export const LocationPickerModal: React.FC<Props> = ({
  visible,
  initialLocation,
  lang,
  onConfirm,
  onClose,
}) => {
  const startLat = initialLocation?.latitude ?? DEFAULT_CENTER.lat;
  const startLng = initialLocation?.longitude ?? DEFAULT_CENTER.lng;

  const [picked, setPicked] = useState<{ lat: number; lng: number }>({
    lat: startLat,
    lng: startLng,
  });

  const html = useMemo(() => {
    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #E2E8F0; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    var map = L.map('map', { zoomControl: true }).setView([${startLat}, ${startLng}], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    var marker = L.marker([${startLat}, ${startLng}], { draggable: true }).addTo(map);

    function sendCoords(latlng) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          lat: latlng.lat,
          lng: latlng.lng
        }));
      }
    }

    map.on('click', function(e) {
      marker.setLatLng(e.latlng);
      sendCoords(e.latlng);
    });

    marker.on('dragend', function() {
      sendCoords(marker.getLatLng());
    });
  </script>
</body>
</html>`;
  }, [startLat, startLng]);

  const handleMessage = (e: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(e.nativeEvent.data);
      if (typeof data?.lat === 'number' && typeof data?.lng === 'number') {
        setPicked({ lat: data.lat, lng: data.lng });
      }
    } catch {
      // Ignore malformed message
    }
  };

  const handleConfirm = () => {
    onConfirm({
      latitude: picked.lat,
      longitude: picked.lng,
      accuracy: null,
      capturedAt: new Date().toISOString(),
      source: 'manual',
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#0F172A" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {lang === 'tr' ? 'Haritadan Konum Seç' : 'Pick Location on Map'}
            </Text>
            <Text style={styles.subtitle}>
              {lang === 'tr'
                ? 'Haritada tam noktaya dokunun veya pini sürükleyin'
                : 'Tap anywhere on the map or drag the pin'}
            </Text>
          </View>
        </View>

        <WebView
          style={styles.map}
          originWhitelist={['*']}
          source={{ html }}
          onMessage={handleMessage}
          javaScriptEnabled
          domStorageEnabled
        />

        <View style={styles.footer}>
          <Text style={styles.coords}>
            {picked.lat.toFixed(6)}, {picked.lng.toFixed(6)}
          </Text>
          <TouchableOpacity
            style={styles.confirmBtn}
            activeOpacity={0.85}
            onPress={handleConfirm}
          >
            <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />
            <Text style={styles.confirmText}>
              {lang === 'tr' ? 'Bu Konumu Kullan' : 'Use This Location'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  title: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 2 },
  map: { flex: 1 },
  footer: {
    padding: 16,
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  coords: {
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  confirmBtn: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1D4ED8',
    borderRadius: 14,
  },
  confirmText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
