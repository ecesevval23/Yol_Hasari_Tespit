import * as ImageManipulator from 'expo-image-manipulator';
import { File } from 'expo-file-system';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB (API_DOKUMANTASYONU.md)
const MAX_DIMENSION = 1920;

export interface PreparedImage {
  uri: string;
  width: number;
  height: number;
  sizeBytes: number | null;
}

function getFileSize(uri: string): number | null {
  try {
    const f = new File(uri);
    return f.exists ? f.size : null;
  } catch {
    return null;
  }
}

/**
 * Normalizes EXIF orientation by re-encoding to JPEG and resizes very large
 * phone camera photos so they stay well under the backend's 10 MiB limit
 * while matching the exact pixel coordinates returned by POST /predict.
 */
export async function prepareImageForUpload(
  uri: string,
  originalWidth?: number,
  originalHeight?: number
): Promise<PreparedImage> {
  const actions: ImageManipulator.Action[] = [];

  if (originalWidth && originalHeight) {
    const longestSide = Math.max(originalWidth, originalHeight);
    if (longestSide > MAX_DIMENSION) {
      if (originalWidth >= originalHeight) {
        actions.push({ resize: { width: MAX_DIMENSION } });
      } else {
        actions.push({ resize: { height: MAX_DIMENSION } });
      }
    }
  }

  const manipulated = await ImageManipulator.manipulateAsync(uri, actions, {
    compress: 0.85,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  const sizeBytes = getFileSize(manipulated.uri);

  if (sizeBytes !== null && sizeBytes > MAX_UPLOAD_BYTES) {
    const compressed = await ImageManipulator.manipulateAsync(
      manipulated.uri,
      [{ resize: { width: 1280 } }],
      { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
    );
    return {
      uri: compressed.uri,
      width: compressed.width,
      height: compressed.height,
      sizeBytes: getFileSize(compressed.uri),
    };
  }

  return {
    uri: manipulated.uri,
    width: manipulated.width,
    height: manipulated.height,
    sizeBytes,
  };
}
