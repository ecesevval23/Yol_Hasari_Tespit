export type DamageClassCode = 'D00' | 'D10' | 'D20' | 'D40';

export interface DamageClassInfo {
  classId: number;
  code: DamageClassCode;
  name: string;
  color: string;
  description: string;
}

export const DAMAGE_CLASSES: Record<DamageClassCode, DamageClassInfo> = {
  D00: {
    classId: 0,
    code: 'D00',
    name: 'Boyuna çatlak',
    color: '#2563EB',
    description: 'Yol eksenine paralel uzanan yüzey çatlağı',
  },
  D10: {
    classId: 1,
    code: 'D10',
    name: 'Enine çatlak',
    color: '#D97706',
    description: 'Yol eksenine dik uzanan yüzey çatlağı',
  },
  D20: {
    classId: 2,
    code: 'D20',
    name: 'Timsah sırtı çatlak',
    color: '#7C3AED',
    description: 'Ağ şeklinde birbirine bağlı yorulma çatlakları',
  },
  D40: {
    classId: 3,
    code: 'D40',
    name: 'Çukur',
    color: '#DC2626',
    description: 'Asfalt yüzeyinde derin bozulma / oyuk',
  },
};

export const DAMAGE_CLASS_LIST: DamageClassInfo[] = Object.values(DAMAGE_CLASSES);

export interface BoundingBox {
  x_min: number;
  y_min: number;
  x_max: number;
  y_max: number;
}

export interface Detection {
  class_id: number;
  class_name: DamageClassCode;
  damage_name: string;
  confidence: number;
  bbox: BoundingBox;
}

export interface PredictionResponse {
  success: true;
  model: string;
  model_version: string;
  image_width: number;
  image_height: number;
  damage_count: number;
  confidence_threshold: number;
  bbox_format: string;
  bbox_coordinate_system: string;
  inference_time_ms: number;
  detections: Detection[];
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export interface HealthResponse {
  success: boolean;
  status: string;
  model_loaded: boolean;
  model: string;
  model_version: string;
  device: string;
  model_load_count: number;
  startup_time_ms: number;
}

export type VerificationStatus = 'pending' | 'approved' | 'corrected' | 'rejected';

export interface VerifiedDetection {
  id: string;
  originalClassCode: DamageClassCode;
  originalDamageName: string;
  finalClassCode: DamageClassCode;
  finalDamageName: string;
  confidence: number;
  bbox: BoundingBox;
  status: VerificationStatus;
}

export interface GeoLocation {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  capturedAt: string;
  source?: 'gps' | 'exif' | 'manual';
}

export interface DamageRecord {
  id: string;
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  createdAt: string;
  location: GeoLocation | null;
  model: string;
  modelVersion: string;
  inferenceTimeMs: number;
  clientRoundTripMs?: number;
  isMock: boolean;
  detections: VerifiedDetection[];
  notes: string;
}

export interface OfflineQueueItem {
  id: string;
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  createdAt: string;
  location: GeoLocation | null;
  status: 'pending' | 'syncing' | 'failed';
  lastError?: string;
}

export interface AppSettings {
  apiBaseUrl: string;
  mockMode: boolean;
  timeoutMs: number;
  language: 'tr' | 'en';
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: 'https://yol-hasari-tespit-api.onrender.com',
  mockMode: false,
  timeoutMs: 60000,
  language: 'tr',
};
