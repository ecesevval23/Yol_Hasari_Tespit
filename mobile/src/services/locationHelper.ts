import * as Location from 'expo-location';
import { GeoLocation } from '../types/damage';

function toDecimalDegrees(value: unknown, ref?: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const sign =
      typeof ref === 'string' && (ref.toUpperCase() === 'S' || ref.toUpperCase() === 'W')
        ? -1
        : 1;
    return value < 0 ? value : value * sign;
  }

  if (Array.isArray(value) && value.length >= 2) {
    const d = Number(value[0]) || 0;
    const m = Number(value[1]) || 0;
    const s = Number(value[2]) || 0;
    let dec = d + m / 60 + s / 3600;
    if (
      typeof ref === 'string' &&
      (ref.toUpperCase() === 'S' || ref.toUpperCase() === 'W')
    ) {
      dec = -Math.abs(dec);
    }
    return Number.isFinite(dec) ? dec : null;
  }

  return null;
}

/**
 * Extracts GPS coordinates embedded in a gallery photo's EXIF metadata,
 * so photos taken earlier at another road location pin to where they were captured.
 */
export function extractLocationFromExif(
  exif?: Record<string, unknown> | null
): GeoLocation | null {
  if (!exif) return null;

  const lat = toDecimalDegrees(exif.GPSLatitude, exif.GPSLatitudeRef);
  const lng = toDecimalDegrees(exif.GPSLongitude, exif.GPSLongitudeRef);

  if (lat === null || lng === null || (lat === 0 && lng === 0)) {
    return null;
  }

  return {
    latitude: lat,
    longitude: lng,
    accuracy: null,
    capturedAt: new Date().toISOString(),
    source: 'exif',
  };
}

export async function captureCurrentLocation(): Promise<{
  location: GeoLocation | null;
  error?: string;
}> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return {
        location: null,
        error: 'Konum izni verilmedi.',
      };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      location: {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        capturedAt: new Date(pos.timestamp).toISOString(),
        source: 'gps',
      },
    };
  } catch {
    return {
      location: null,
      error: 'GPS konumu alınamadı.',
    };
  }
}

export function formatCoordinates(loc: GeoLocation | null, emptyLabel = 'Konum bilgisi yok'): string {
  if (!loc) return emptyLabel;
  return `${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}`;
}
