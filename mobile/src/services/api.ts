import { File, UploadType } from 'expo-file-system';
import {
  ApiErrorResponse,
  DAMAGE_CLASSES,
  HealthResponse,
  PredictionResponse,
} from '../types/damage';

export class ApiClientError extends Error {
  statusCode?: number;
  code: string;
  isNetworkError: boolean;

  constructor(
    message: string,
    options: { statusCode?: number; code?: string; isNetworkError?: boolean } = {}
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = options.statusCode;
    this.code = options.code ?? 'UNKNOWN_ERROR';
    this.isNetworkError = options.isNetworkError ?? false;
  }
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError(
        `Sunucu yanıt süresi aşıldı (${Math.round(timeoutMs / 1000)} sn). Sunucu uykudan uyanıyor olabilir; lütfen tekrar deneyin.`,
        { code: 'TIMEOUT', isNetworkError: true }
      );
    }
    const detail = err instanceof Error ? ` (${err.message})` : '';
    throw new ApiClientError(
      `Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.${detail}`,
      { code: 'NETWORK_ERROR', isNetworkError: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

function mapHttpError(status: number, body?: ApiErrorResponse | null): ApiClientError {
  const serverMsg = body?.error?.message;
  const serverCode = body?.error?.code;

  if (serverMsg) {
    return new ApiClientError(serverMsg, {
      statusCode: status,
      code: serverCode ?? `HTTP_${status}`,
    });
  }

  switch (status) {
    case 400:
      return new ApiClientError('Boş veya geçersiz görüntü gönderildi.', {
        statusCode: 400,
        code: 'BAD_REQUEST',
      });
    case 413:
      return new ApiClientError('Görüntü boyutu 10 MB sınırını aşıyor.', {
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
      });
    case 415:
      return new ApiClientError(
        'Desteklenmeyen görüntü formatı. Sadece JPEG ve PNG desteklenir.',
        {
          statusCode: 415,
          code: 'UNSUPPORTED_MEDIA_TYPE',
        }
      );
    case 422:
      return new ApiClientError('Geçersiz istek veya görüntü boyutları sınır dışında.', {
        statusCode: 422,
        code: 'UNPROCESSABLE_ENTITY',
      });
    case 503:
      return new ApiClientError(
        'Yapay zeka modeli henüz hazır değil. Birkaç saniye sonra tekrar deneyin.',
        {
          statusCode: 503,
          code: 'MODEL_NOT_READY',
        }
      );
    case 500:
      return new ApiClientError('Sunucu iç hatası oluştu. Lütfen tekrar deneyin.', {
        statusCode: 500,
        code: 'INTERNAL_ERROR',
      });
    default:
      return new ApiClientError(
        `Sunucu beklenmeyen durum kodu döndürdü (HTTP ${status}).`,
        {
          statusCode: status,
          code: `HTTP_${status}`,
        }
      );
  }
}

export async function checkServerHealth(
  apiBaseUrl: string,
  timeoutMs = 60000
): Promise<HealthResponse> {
  const base = normalizeBaseUrl(apiBaseUrl);
  const res = await fetchWithTimeout(`${base}/health`, { method: 'GET' }, timeoutMs);
  const json = await res.json().catch(() => null);

  if (!res.ok) {
    throw mapHttpError(res.status, json);
  }
  return json as HealthResponse;
}

/**
 * Uploads the prepared road image using expo-file-system's native multipart uploader
 * (OkHttp on Android / URLSession on iOS), avoiding React Native fetch FormData issues.
 */
export async function predictRoadDamage(
  apiBaseUrl: string,
  imageUri: string,
  timeoutMs = 75000
): Promise<{ response: PredictionResponse; roundTripMs: number }> {
  const base = normalizeBaseUrl(apiBaseUrl);
  const ext = imageUri.split('.').pop()?.toLowerCase();
  const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const file = new File(imageUri);
    const result = await file.upload(`${base}/predict`, {
      httpMethod: 'POST',
      uploadType: UploadType.MULTIPART,
      fieldName: 'file',
      mimeType,
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    const roundTripMs = Date.now() - startedAt;
    let json: PredictionResponse | ApiErrorResponse | null = null;
    try {
      json = JSON.parse(result.body);
    } catch {
      json = null;
    }

    if (result.status < 200 || result.status >= 300 || !json || json.success === false) {
      throw mapHttpError(
        result.status,
        json && json.success === false ? json : null
      );
    }

    return {
      response: json as PredictionResponse,
      roundTripMs,
    };
  } catch (err: unknown) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError(
        `Sunucu yanıt süresi aşıldı (${Math.round(timeoutMs / 1000)} sn). Sunucu uykudan uyanıyor olabilir; lütfen tekrar deneyin.`,
        { code: 'TIMEOUT', isNetworkError: true }
      );
    }
    const detail = err instanceof Error ? ` (${err.message})` : '';
    throw new ApiClientError(
      `Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.${detail}`,
      { code: 'NETWORK_ERROR', isNetworkError: true }
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function mockPredictRoadDamage(
  imageWidth: number,
  imageHeight: number
): Promise<{ response: PredictionResponse; roundTripMs: number }> {
  const startedAt = Date.now();
  await new Promise((resolve) => setTimeout(resolve, 650));

  const w = imageWidth || 800;
  const h = imageHeight || 600;

  const response: PredictionResponse = {
    success: true,
    model: 'YOLOv8n (Mock)',
    model_version: '1.0.0',
    image_width: w,
    image_height: h,
    damage_count: 2,
    confidence_threshold: 0.25,
    bbox_format: 'xyxy',
    bbox_coordinate_system: 'original_image_pixels',
    inference_time_ms: 184.5,
    detections: [
      {
        class_id: DAMAGE_CLASSES.D40.classId,
        class_name: 'D40',
        damage_name: DAMAGE_CLASSES.D40.name,
        confidence: 0.78,
        bbox: {
          x_min: w * 0.22,
          y_min: h * 0.45,
          x_max: w * 0.54,
          y_max: h * 0.72,
        },
      },
      {
        class_id: DAMAGE_CLASSES.D00.classId,
        class_name: 'D00',
        damage_name: DAMAGE_CLASSES.D00.name,
        confidence: 0.61,
        bbox: {
          x_min: w * 0.58,
          y_min: h * 0.2,
          x_max: w * 0.76,
          y_max: h * 0.65,
        },
      },
    ],
  };

  return {
    response,
    roundTripMs: Date.now() - startedAt,
  };
}
