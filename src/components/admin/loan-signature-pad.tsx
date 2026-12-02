import { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';

type Point = { x: number; y: number };
type Stroke = Point[];

function getPoint(
  event: { nativeEvent: { locationX: number; locationY: number } },
  size: { width: number; height: number },
): Point {
  return {
    x: Math.max(0, Math.min(size.width, event.nativeEvent.locationX)),
    y: Math.max(0, Math.min(size.height, event.nativeEvent.locationY)),
  };
}

function createSvg(strokes: Stroke[], size: { width: number; height: number }) {
  const paths = strokes
    .filter((stroke) => stroke.length > 1)
    .map((stroke) => {
      const [first, ...rest] = stroke;
      const svgPoint = (point: Point) =>
        `${(point.x * 600 / size.width).toFixed(1)},${(point.y * 240 / size.height).toFixed(1)}`;
      const points = rest.map((point) => ` L${svgPoint(point)}`).join('');
      return `<path d="M${svgPoint(first)}${points}" fill="none" stroke="#17243A" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"/>`;
    });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="240" viewBox="0 0 600 240">${paths.join('')}</svg>`;
}

export function LoanSignaturePad({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (svg: string) => void;
}) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const size = useRef({ width: 1, height: 120 });
  const panResponder = useMemo(
    () => PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        setStrokes((current) => [...current, [getPoint(event, size.current)]]);
      },
      onPanResponderMove: (event) => {
        const point = getPoint(event, size.current);
        setStrokes((current) => {
          if (current.length === 0) return [[point]];
          const next = [...current];
          const lastStroke = next.at(-1) ?? [];
          next[next.length - 1] = [...lastStroke, point];
          return next;
        });
      },
    }),
    [],
  );
  const canSave = strokes.some((stroke) => stroke.length > 1);

  return (
    <View style={styles.container}>
      <Text style={styles.instructions}>Draw your signature below.</Text>
      <View
        {...panResponder.panHandlers}
        onLayout={(event) => {
          size.current = {
            width: Math.max(1, event.nativeEvent.layout.width),
            height: Math.max(1, event.nativeEvent.layout.height),
          };
        }}
        style={styles.pad}>
        {strokes.flatMap((stroke, strokeIndex) =>
          stroke.slice(1).map((point, pointIndex) => {
            const previous = stroke[pointIndex];
            const dx = point.x - previous.x;
            const dy = point.y - previous.y;
            const length = Math.hypot(dx, dy);
            if (length < 0.2) return null;
            return (
              <View
                key={`${strokeIndex}-${pointIndex}`}
                style={[
                  styles.ink,
                  {
                    left: (point.x + previous.x) / 2 - length / 2,
                    top: (point.y + previous.y) / 2 - 1.5,
                    width: length,
                    transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                  },
                ]}
              />
            );
          }),
        )}
      </View>
      <View style={styles.actions}>
        <Pressable onPress={() => setStrokes([])} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Clear</Text>
        </Pressable>
        <Pressable onPress={onCancel} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Cancel</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!canSave}
          onPress={() => onSave(createSvg(strokes, size.current))}
          style={[styles.saveButton, !canSave && styles.disabledButton]}>
          <Text style={styles.saveButtonText}>Use signature</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  instructions: { color: '#68758A', fontSize: 13 },
  pad: {
    height: 120,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#D9E1ED',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
  },
  ink: {
    position: 'absolute',
    height: 3,
    borderRadius: 2,
    backgroundColor: '#17243A',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  secondaryButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#EEF3FB',
  },
  secondaryButtonText: { color: '#123C91', fontSize: 12, fontWeight: '700' },
  saveButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: '#123C91',
  },
  saveButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  disabledButton: { opacity: 0.5 },
});
