import React, { useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { DAMAGE_CLASSES, VerifiedDetection } from '../types/damage';

interface Props {
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  detections: VerifiedDetection[];
  selectedId?: string | null;
  onSelectDetection?: (id: string) => void;
  height?: number;
}

/**
 * Renders the road image in `contain` mode and draws bounding boxes using
 * the exact coordinate transformation specified in API_DOKUMANTASYONU.md §10:
 *   scale = min(viewWidth / imageWidth, viewHeight / imageHeight)
 *   offsetX = (viewWidth - imageWidth * scale) / 2
 *   offsetY = (viewHeight - imageHeight * scale) / 2
 *   screenX = offsetX + originalX * scale
 *   screenY = offsetY + originalY * scale
 */
export const DetectionOverlay: React.FC<Props> = ({
  imageUri,
  imageWidth,
  imageHeight,
  detections,
  selectedId,
  onSelectDetection,
  height = 300,
}) => {
  const [layout, setLayout] = useState({ width: 0, height: 0 });

  const handleLayout = (e: LayoutChangeEvent) => {
    const { width, height: h } = e.nativeEvent.layout;
    setLayout({ width, height: h });
  };

  const canDraw = layout.width > 0 && layout.height > 0 && imageWidth > 0 && imageHeight > 0;
  const scale = canDraw
    ? Math.min(layout.width / imageWidth, layout.height / imageHeight)
    : 1;
  const offsetX = canDraw ? (layout.width - imageWidth * scale) / 2 : 0;
  const offsetY = canDraw ? (layout.height - imageHeight * scale) / 2 : 0;

  return (
    <View style={[styles.container, { height }]} onLayout={handleLayout}>
      <Image
        source={{ uri: imageUri }}
        style={styles.image}
        resizeMode="contain"
      />
      {canDraw &&
        detections.map((det) => {
          const left = offsetX + det.bbox.x_min * scale;
          const top = offsetY + det.bbox.y_min * scale;
          const boxWidth = Math.max(12, (det.bbox.x_max - det.bbox.x_min) * scale);
          const boxHeight = Math.max(12, (det.bbox.y_max - det.bbox.y_min) * scale);

          const classInfo = DAMAGE_CLASSES[det.finalClassCode];
          const isRejected = det.status === 'rejected';
          const isSelected = selectedId === det.id;
          const borderColor = isRejected ? '#94A3B8' : classInfo.color;

          return (
            <TouchableOpacity
              key={det.id}
              activeOpacity={0.85}
              onPress={() => onSelectDetection?.(det.id)}
              style={[
                styles.box,
                {
                  left,
                  top,
                  width: boxWidth,
                  height: boxHeight,
                  borderColor,
                  borderWidth: isSelected ? 3 : 2,
                  borderStyle: isRejected ? 'dashed' : 'solid',
                  opacity: isRejected ? 0.45 : 1,
                },
              ]}
            >
              <View style={[styles.badge, { backgroundColor: borderColor }]}>
                <Text style={styles.badgeText} numberOfLines={1}>
                  {det.finalClassCode} %{Math.round(det.confidence * 100)}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  box: {
    position: 'absolute',
    borderRadius: 4,
  },
  badge: {
    position: 'absolute',
    top: -18,
    left: -2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
});
