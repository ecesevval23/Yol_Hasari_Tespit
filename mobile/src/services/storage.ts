import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import {
  AppSettings,
  DamageRecord,
  DEFAULT_SETTINGS,
  OfflineQueueItem,
} from '../types/damage';

const KEYS = {
  RECORDS: '@yol_hasari/records_v1',
  QUEUE: '@yol_hasari/offline_queue_v1',
  SETTINGS: '@yol_hasari/settings_v1',
};

function getPhotoDir(): Directory {
  const dir = new Directory(Paths.document, 'road_damage_photos');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

export async function persistImageLocally(sourceUri: string): Promise<string> {
  try {
    const photoDir = getPhotoDir();
    if (sourceUri.startsWith(photoDir.uri)) return sourceUri;

    const filename = `road_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`;
    const sourceFile = new File(sourceUri);
    const destFile = new File(photoDir, filename);
    sourceFile.copy(destFile);
    return destFile.uri;
  } catch {
    return sourceUri;
  }
}

export async function loadRecords(): Promise<DamageRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.RECORDS);
    return raw ? (JSON.parse(raw) as DamageRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveRecords(records: DamageRecord[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.RECORDS, JSON.stringify(records));
}

export async function addDamageRecord(record: DamageRecord): Promise<DamageRecord[]> {
  const existing = await loadRecords();
  const next = [record, ...existing];
  await saveRecords(next);
  return next;
}

export async function deleteDamageRecord(id: string): Promise<DamageRecord[]> {
  const existing = await loadRecords();
  const target = existing.find((r) => r.id === id);
  if (target?.imageUri) {
    try {
      const f = new File(target.imageUri);
      if (f.exists) f.delete();
    } catch {
      // Ignore cleanup error
    }
  }
  const next = existing.filter((r) => r.id !== id);
  await saveRecords(next);
  return next;
}

export async function loadOfflineQueue(): Promise<OfflineQueueItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.QUEUE);
    return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveOfflineQueue(queue: OfflineQueueItem[]): Promise<void> {
  await AsyncStorage.setItem(KEYS.QUEUE, JSON.stringify(queue));
}

export async function addToOfflineQueue(item: OfflineQueueItem): Promise<OfflineQueueItem[]> {
  const existing = await loadOfflineQueue();
  const next = [item, ...existing];
  await saveOfflineQueue(next);
  return next;
}

export async function removeFromOfflineQueue(id: string): Promise<OfflineQueueItem[]> {
  const existing = await loadOfflineQueue();
  const next = existing.filter((item) => item.id !== id);
  await saveOfflineQueue(next);
  return next;
}

export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.SETTINGS);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const merged: AppSettings = { ...DEFAULT_SETTINGS, ...parsed };
    // Migrate old placeholder local IP to the live Render cloud backend automatically
    if (!merged.apiBaseUrl || merged.apiBaseUrl === 'http://192.168.1.100:8000') {
      merged.apiBaseUrl = DEFAULT_SETTINGS.apiBaseUrl;
    }
    if (merged.timeoutMs < 60000) {
      merged.timeoutMs = DEFAULT_SETTINGS.timeoutMs;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await AsyncStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}
