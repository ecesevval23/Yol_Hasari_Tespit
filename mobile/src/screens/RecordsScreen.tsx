import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  AppSettings,
  DAMAGE_CLASSES,
  DamageRecord,
  OfflineQueueItem,
  PredictionResponse,
} from '../types/damage';
import { formatCoordinates } from '../services/locationHelper';
import {
  exportRecordsAsJson,
  exportRecordsAsPdf,
  shareRecordsSummary,
} from '../services/reportExport';
import { mockPredictRoadDamage, predictRoadDamage } from '../services/api';
import { DAMAGE_TRANSLATIONS, STRINGS } from '../i18n/translations';
import { PhotoViewerModal } from '../components/PhotoViewerModal';

interface Props {
  records: DamageRecord[];
  queue: OfflineQueueItem[];
  settings: AppSettings;
  isOnline: boolean;
  onDeleteRecord: (id: string) => Promise<void>;
  onDeleteQueueItem: (id: string) => Promise<void>;
  onSyncItemReadyForReview: (payload: {
    queueItemId: string;
    image: { uri: string; width: number; height: number; sizeBytes: null };
    location: OfflineQueueItem['location'];
    prediction: PredictionResponse;
    roundTripMs: number;
    isMock: boolean;
  }) => void;
}

export const RecordsScreen: React.FC<Props> = ({
  records,
  queue,
  settings,
  isOnline,
  onDeleteRecord,
  onDeleteQueueItem,
  onSyncItemReadyForReview,
}) => {
  const lang = settings.language;
  const t = STRINGS[lang].records;
  const dmgNames = DAMAGE_TRANSLATIONS[lang];

  const [subTab, setSubTab] = useState<'verified' | 'queue'>('verified');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [viewerRecord, setViewerRecord] = useState<DamageRecord | null>(null);

  const totalDamages = useMemo(
    () =>
      records.reduce(
        (sum, rec) =>
          sum + rec.detections.filter((d) => d.status !== 'rejected').length,
        0
      ),
    [records]
  );

  const handleExportPdf = async (list: DamageRecord[]) => {
    if (list.length === 0) return;
    setExporting(true);
    try {
      await exportRecordsAsPdf(list);
    } catch (err) {
      Alert.alert(
        'PDF',
        err instanceof Error ? err.message : 'PDF error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleExportJson = async (list: DamageRecord[]) => {
    if (list.length === 0) return;
    setExporting(true);
    try {
      await exportRecordsAsJson(list);
    } catch (err) {
      Alert.alert(
        'JSON',
        err instanceof Error ? err.message : 'JSON error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSyncSingle = async (item: OfflineQueueItem) => {
    if (!settings.mockMode && !isOnline) {
      Alert.alert(STRINGS[lang].analyze.offlineTitle, STRINGS[lang].analyze.offlineMsg);
      return;
    }

    setSyncingId(item.id);
    try {
      const { response, roundTripMs } = settings.mockMode
        ? await mockPredictRoadDamage(item.imageWidth, item.imageHeight)
        : await predictRoadDamage(settings.apiBaseUrl, item.imageUri, settings.timeoutMs);

      onSyncItemReadyForReview({
        queueItemId: item.id,
        image: {
          uri: item.imageUri,
          width: item.imageWidth,
          height: item.imageHeight,
          sizeBytes: null,
        },
        location: item.location,
        prediction: response,
        roundTripMs,
        isMock: settings.mockMode,
      });
    } catch (err) {
      Alert.alert(
        STRINGS[lang].analyze.connectionError,
        err instanceof Error ? err.message : 'Sync error'
      );
    } finally {
      setSyncingId(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Summary Stats Strip */}
      <View style={styles.statsBar}>
        <View style={styles.statBox}>
          <Text style={styles.statNum}>{records.length}</Text>
          <Text style={styles.statLabel}>{t.statRecords}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={[styles.statNum, { color: '#DC2626' }]}>{totalDamages}</Text>
          <Text style={styles.statLabel}>{t.statDamages}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <Text style={[styles.statNum, { color: '#D97706' }]}>{queue.length}</Text>
          <Text style={styles.statLabel}>{t.statQueue}</Text>
        </View>
      </View>

      {/* Sub-tabs */}
      <View style={styles.segmentWrap}>
        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'verified' && styles.segmentActive]}
          onPress={() => setSubTab('verified')}
        >
          <Text
            style={[
              styles.segmentText,
              subTab === 'verified' && styles.segmentTextActive,
            ]}
          >
            {t.verifiedTab} ({records.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentBtn, subTab === 'queue' && styles.segmentActive]}
          onPress={() => setSubTab('queue')}
        >
          <Text
            style={[styles.segmentText, subTab === 'queue' && styles.segmentTextActive]}
          >
            {t.queueTab} ({queue.length})
          </Text>
        </TouchableOpacity>
      </View>

      {subTab === 'verified' ? (
        <ScrollView contentContainerStyle={styles.content}>
          {records.length > 0 && (
            <View style={styles.exportRow}>
              <TouchableOpacity
                style={[styles.exportBtn, { flex: 1 }]}
                onPress={() => handleExportPdf(records)}
                disabled={exporting}
              >
                <Ionicons name="document-text" size={20} color="#FFFFFF" />
                <Text style={styles.exportBtnText}>{t.pdfReport}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.exportJsonBtn, { flex: 1 }]}
                onPress={() => handleExportJson(records)}
                disabled={exporting}
              >
                <Ionicons name="share-social-outline" size={20} color="#1D4ED8" />
                <Text style={styles.exportJsonText}>{t.jsonExport}</Text>
              </TouchableOpacity>
            </View>
          )}

          {records.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="albums-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>{t.emptyVerifiedTitle}</Text>
              <Text style={styles.emptySub}>{t.emptyVerifiedSub}</Text>
            </View>
          ) : (
            records.map((rec) => {
              const active = rec.detections.filter((d) => d.status !== 'rejected');
              return (
                <View key={rec.id} style={styles.card}>
                  <View style={styles.row}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => setViewerRecord(rec)}
                    >
                      <Image source={{ uri: rec.imageUri }} style={styles.thumb} />
                    </TouchableOpacity>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={styles.dateText}>
                        {new Date(rec.createdAt).toLocaleString(
                          lang === 'tr' ? 'tr-TR' : 'en-US'
                        )}
                      </Text>
                      <Text style={styles.coordText}>
                        {formatCoordinates(rec.location, STRINGS[lang].analyze.noLocation)}
                      </Text>
                      <View style={styles.badgeRow}>
                        {active.length === 0 ? (
                          <Text style={styles.noDamageBadge}>{t.noDamage}</Text>
                        ) : (
                          active.map((d) => (
                            <View
                              key={d.id}
                              style={[
                                styles.classBadge,
                                { backgroundColor: DAMAGE_CLASSES[d.finalClassCode].color },
                              ]}
                            >
                              <Text style={styles.classBadgeText}>
                                {dmgNames[d.finalClassCode].name}
                              </Text>
                            </View>
                          ))
                        )}
                      </View>
                      {!!rec.notes && (
                        <Text style={styles.noteText} numberOfLines={2}>
                          {rec.notes}
                        </Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.cardActions}>
                    <TouchableOpacity
                      style={styles.smallAction}
                      onPress={() => handleExportPdf([rec])}
                    >
                      <Ionicons name="document-text-outline" size={16} color="#1D4ED8" />
                      <Text style={styles.smallActionText}>PDF</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallAction}
                      onPress={() => handleExportJson([rec])}
                    >
                      <Ionicons name="code-slash-outline" size={16} color="#1D4ED8" />
                      <Text style={styles.smallActionText}>JSON</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallAction}
                      onPress={() => shareRecordsSummary([rec])}
                    >
                      <Ionicons name="share-social-outline" size={16} color="#1D4ED8" />
                      <Text style={styles.smallActionText}>
                        {lang === 'tr' ? 'Paylaş' : 'Share'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallActionDanger}
                      onPress={() =>
                        Alert.alert(t.deleteTitle, t.deleteMsg, [
                          { text: STRINGS[lang].analyze.cancel, style: 'cancel' },
                          {
                            text: t.delete,
                            style: 'destructive',
                            onPress: () => onDeleteRecord(rec.id),
                          },
                        ])
                      }
                    >
                      <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      <Text style={styles.smallActionDangerText}>{t.delete}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {queue.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cloud-done-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>{t.emptyQueueTitle}</Text>
              <Text style={styles.emptySub}>{t.emptyQueueSub}</Text>
            </View>
          ) : (
            queue.map((item) => (
              <View key={item.id} style={styles.card}>
                <View style={styles.row}>
                  <Image source={{ uri: item.imageUri }} style={styles.thumb} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={styles.dateText}>
                      {new Date(item.createdAt).toLocaleString(
                        lang === 'tr' ? 'tr-TR' : 'en-US'
                      )}
                    </Text>
                    <Text style={styles.coordText}>
                      {formatCoordinates(item.location, STRINGS[lang].analyze.noLocation)}
                    </Text>
                    <Text style={styles.pendingTag}>{t.pendingAnalysis}</Text>
                  </View>
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity
                    style={[styles.syncBtn, { flex: 1 }]}
                    onPress={() => handleSyncSingle(item)}
                    disabled={syncingId !== null}
                  >
                    {syncingId === item.id ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />
                        <Text style={styles.syncBtnText}>{t.analyzeNow}</Text>
                      </>
                    )}
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallActionDanger}
                    onPress={() => onDeleteQueueItem(item.id)}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </ScrollView>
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
  statsBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    alignItems: 'center',
  },
  statBox: { flex: 1, alignItems: 'center', gap: 2 },
  statNum: { fontSize: 22, fontWeight: '800', color: '#1D4ED8' },
  statLabel: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  statDivider: { width: 1, height: 28, backgroundColor: '#E2E8F0' },
  segmentWrap: {
    flexDirection: 'row',
    padding: 12,
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  segmentBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: '#1D4ED8' },
  segmentText: { fontSize: 15, fontWeight: '700', color: '#475569' },
  segmentTextActive: { color: '#FFFFFF' },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  exportRow: { flexDirection: 'row', gap: 10 },
  exportBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1D4ED8',
    borderRadius: 14,
  },
  exportBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  exportJsonBtn: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
  },
  exportJsonText: { color: '#1D4ED8', fontWeight: '700', fontSize: 15 },
  emptyBox: {
    alignItems: 'center',
    padding: 36,
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginTop: 12,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: '#334155' },
  emptySub: { fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 21 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    gap: 12,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  row: { flexDirection: 'row', gap: 12 },
  thumb: { width: 84, height: 84, borderRadius: 12, backgroundColor: '#E2E8F0' },
  dateText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  coordText: { fontSize: 13, color: '#64748B' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  classBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  classBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  noDamageBadge: { fontSize: 13, color: '#64748B' },
  noteText: { fontSize: 13, color: '#334155' },
  pendingTag: { fontSize: 13, fontWeight: '700', color: '#D97706' },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  smallAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  smallActionText: { fontSize: 13, fontWeight: '700', color: '#1D4ED8' },
  smallActionDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
  },
  smallActionDangerText: { fontSize: 13, fontWeight: '700', color: '#DC2626' },
  syncBtn: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1D4ED8',
    borderRadius: 12,
  },
  syncBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
