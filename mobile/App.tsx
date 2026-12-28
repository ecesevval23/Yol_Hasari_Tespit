import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import {
  AppSettings,
  DamageRecord,
  DEFAULT_SETTINGS,
  OfflineQueueItem,
  PredictionResponse,
} from './src/types/damage';
import {
  addDamageRecord,
  addToOfflineQueue,
  deleteDamageRecord,
  loadOfflineQueue,
  loadRecords,
  loadSettings,
  removeFromOfflineQueue,
  saveSettings,
} from './src/services/storage';
import { AnalyzeScreen } from './src/screens/AnalyzeScreen';
import { MapScreen } from './src/screens/MapScreen';
import { RecordsScreen } from './src/screens/RecordsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { STRINGS } from './src/i18n/translations';

type TabKey = 'analyze' | 'map' | 'records' | 'settings';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('analyze');
  const [records, setRecords] = useState<DamageRecord[]>([]);
  const [queue, setQueue] = useState<OfflineQueueItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [externalReview, setExternalReview] = useState<{
    queueItemId: string;
    image: { uri: string; width: number; height: number; sizeBytes: null };
    location: OfflineQueueItem['location'];
    prediction: PredictionResponse;
    roundTripMs: number;
    isMock: boolean;
  } | null>(null);

  useEffect(() => {
    (async () => {
      const [r, q, s] = await Promise.all([
        loadRecords(),
        loadOfflineQueue(),
        loadSettings(),
      ]);
      setRecords(r);
      setQueue(q);
      setSettings(s);
    })();

    const unsub = NetInfo.addEventListener((state) => {
      setIsOnline(Boolean(state.isConnected));
    });
    return () => unsub();
  }, []);

  const handleSaveVerifiedRecord = async (
    record: DamageRecord,
    queueItemId?: string
  ) => {
    const nextRecords = await addDamageRecord(record);
    setRecords(nextRecords);
    if (queueItemId) {
      const nextQueue = await removeFromOfflineQueue(queueItemId);
      setQueue(nextQueue);
    }
  };

  const handleQueueOffline = async (item: OfflineQueueItem) => {
    const nextQueue = await addToOfflineQueue(item);
    setQueue(nextQueue);
  };

  const handleDeleteRecord = async (id: string) => {
    const next = await deleteDamageRecord(id);
    setRecords(next);
  };

  const handleDeleteQueueItem = async (id: string) => {
    const next = await removeFromOfflineQueue(id);
    setQueue(next);
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const lang = settings.language;
  const t = STRINGS[lang];

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="dark" />

        {/* Clean Modern Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>{t.headers[activeTab]}</Text>
          {!isOnline && (
            <View style={styles.offlineBadge}>
              <Ionicons name="cloud-offline" size={14} color="#DC2626" />
              <Text style={styles.offlineBadgeText}>{t.offline}</Text>
            </View>
          )}
        </View>

        {/* Active Screen */}
        <View style={styles.body}>
          {activeTab === 'analyze' && (
            <AnalyzeScreen
              settings={settings}
              isOnline={isOnline}
              externalReview={externalReview}
              onClearExternalReview={() => setExternalReview(null)}
              onSaveVerifiedRecord={handleSaveVerifiedRecord}
              onQueueOffline={handleQueueOffline}
            />
          )}
          {activeTab === 'map' && (
            <MapScreen
              records={records}
              lang={lang}
              onPressNewScan={() => setActiveTab('analyze')}
            />
          )}
          {activeTab === 'records' && (
            <RecordsScreen
              records={records}
              queue={queue}
              settings={settings}
              isOnline={isOnline}
              onDeleteRecord={handleDeleteRecord}
              onDeleteQueueItem={handleDeleteQueueItem}
              onSyncItemReadyForReview={(payload) => {
                setExternalReview(payload);
                setActiveTab('analyze');
              }}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsScreen
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </View>

        {/* Spacious Bottom Tab Bar */}
        <View style={styles.tabBar}>
          {(
            [
              {
                key: 'analyze',
                label: t.tabs.analyze,
                icon: 'camera-outline',
                activeIcon: 'camera',
              },
              {
                key: 'map',
                label: t.tabs.map,
                icon: 'map-outline',
                activeIcon: 'map',
              },
              {
                key: 'records',
                label:
                  queue.length > 0
                    ? `${t.tabs.records} (${queue.length})`
                    : t.tabs.records,
                icon: 'albums-outline',
                activeIcon: 'albums',
              },
              {
                key: 'settings',
                label: t.tabs.settings,
                icon: 'settings-outline',
                activeIcon: 'settings',
              },
            ] as const
          ).map((tab) => {
            const focused = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={styles.tabItem}
                activeOpacity={0.7}
                onPress={() => setActiveTab(tab.key)}
              >
                <View style={[styles.tabIconWrap, focused && styles.tabIconWrapActive]}>
                  <Ionicons
                    name={focused ? tab.activeIcon : tab.icon}
                    size={24}
                    color={focused ? '#1D4ED8' : '#64748B'}
                  />
                </View>
                <Text style={[styles.tabLabel, focused && styles.tabLabelActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitle: {
    color: '#0F172A',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
  },
  offlineBadgeText: { color: '#DC2626', fontSize: 13, fontWeight: '700' },
  body: { flex: 1, backgroundColor: '#F8FAFC' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
    paddingBottom: 6,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabIconWrap: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 16 },
  tabIconWrapActive: { backgroundColor: '#EFF6FF' },
  tabLabel: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  tabLabelActive: { color: '#1D4ED8', fontWeight: '700' },
});
