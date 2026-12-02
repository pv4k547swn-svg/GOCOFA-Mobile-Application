import { StyleSheet, View } from 'react-native';
import type { DimensionValue } from 'react-native';

type PatternKind = 'bean' | 'droplet';

type Position = {
  top?: DimensionValue;
  right?: DimensionValue;
  bottom?: DimensionValue;
  left?: DimensionValue;
};

type PatternItem = Position & {
  kind: PatternKind;
  size: number;
  color: string;
  opacity: number;
  rotation: number;
  outline?: boolean;
};

const cocoa = '#4A2C1A';
const caramel = '#A8673C';
const gold = '#C8923C';
const matcha = '#2F6B4F';
const cream = '#F6E6D2';

const halos = [
  { size: 300, top: '-14%', left: '-24%', color: caramel, opacity: 0.06, rotation: -18 },
  { size: 250, top: '26%', right: '-26%', color: gold, opacity: 0.055, rotation: 22 },
  { size: 320, bottom: '-18%', left: '-20%', color: cocoa, opacity: 0.035, rotation: 10 },
  { size: 220, bottom: '18%', right: '-22%', color: matcha, opacity: 0.04, rotation: -14 },
] as const satisfies readonly (Position & {
  size: number;
  color: string;
  opacity: number;
  rotation: number;
})[];

const items = [
  // Top frame
  { kind: 'droplet', top: '4%', left: '7%', size: 14, color: cocoa, opacity: 0.18, rotation: 18 },
  { kind: 'droplet', top: '8%', left: '15%', size: 8, color: caramel, opacity: 0.24, rotation: -22 },
  { kind: 'bean', top: '6%', right: '8%', size: 16, color: cocoa, opacity: 0.13, rotation: -28 },
  { kind: 'droplet', top: '13%', right: '17%', size: 10, color: gold, opacity: 0.28, rotation: 32 },
  { kind: 'droplet', top: '19%', right: '4%', size: 15, color: cocoa, opacity: 0.14, rotation: -14 },
  { kind: 'droplet', top: '24%', left: '4%', size: 11, color: gold, opacity: 0.22, rotation: 20 },
  { kind: 'droplet', top: '17%', left: '24%', size: 10, color: cocoa, opacity: 0.2, rotation: -8, outline: true },

  // Middle edges
  { kind: 'bean', top: '37%', left: '-2%', size: 24, color: cocoa, opacity: 0.09, rotation: 32 },
  { kind: 'droplet', top: '43%', right: '3%', size: 13, color: caramel, opacity: 0.18, rotation: -32 },
  { kind: 'droplet', top: '55%', left: '6%', size: 9, color: cocoa, opacity: 0.18, rotation: 24 },
  { kind: 'droplet', top: '60%', right: '8%', size: 8, color: gold, opacity: 0.24, rotation: -16 },
  { kind: 'bean', top: '66%', right: '-1%', size: 20, color: caramel, opacity: 0.1, rotation: -22 },

  // Bottom frame
  { kind: 'droplet', bottom: '25%', left: '5%', size: 12, color: gold, opacity: 0.2, rotation: -18 },
  { kind: 'droplet', bottom: '19%', right: '6%', size: 15, color: cocoa, opacity: 0.13, rotation: 16 },
  { kind: 'bean', bottom: '13%', left: '3%', size: 18, color: cocoa, opacity: 0.1, rotation: 38 },
  { kind: 'droplet', bottom: '9%', left: '14%', size: 8, color: caramel, opacity: 0.24, rotation: 28 },
  { kind: 'droplet', bottom: '5%', right: '15%', size: 11, color: cocoa, opacity: 0.16, rotation: 8 },
  { kind: 'droplet', bottom: '15%', right: '23%', size: 12, color: gold, opacity: 0.24, rotation: -26, outline: true },
] as const satisfies readonly PatternItem[];

function positionStyle(item: Position) {
  return {
    position: 'absolute' as const,
    top: item.top,
    right: item.right,
    bottom: item.bottom,
    left: item.left,
  };
}

function Droplet({ item }: { item: PatternItem }) {
  const { size, color, opacity, rotation, outline } = item;

  return (
    <View style={[positionStyle(item), { opacity }]}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderBottomRightRadius: size * 0.12,
          borderWidth: outline ? Math.max(1.2, size * 0.08) : 0,
          borderColor: color,
          backgroundColor: outline ? 'transparent' : color,
          transform: [{ rotate: `${rotation}deg` }],
        }}
      />
    </View>
  );
}

function Bean({ item }: { item: PatternItem }) {
  const { size, color, opacity, rotation } = item;

  return (
    <View style={[positionStyle(item), { opacity, transform: [{ rotate: `${rotation}deg` }] }]}>
      <View
        style={{
          width: size,
          height: size * 1.4,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: size * 0.5,
          backgroundColor: color,
        }}>
        <View
          style={{
            width: Math.max(1.2, size * 0.08),
            height: size * 0.85,
            borderRadius: size,
            backgroundColor: cream,
            opacity: 0.5,
            transform: [{ rotate: '14deg' }],
          }}
        />
      </View>
    </View>
  );
}

export function CocoaDropletPattern() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.container}>
      {halos.map((halo, index) => (
        <View
          key={`halo-${index}`}
          style={{
            ...positionStyle(halo),
            width: halo.size,
            height: halo.size,
            borderRadius: halo.size / 2,
            backgroundColor: halo.color,
            opacity: halo.opacity,
            transform: [{ rotate: `${halo.rotation}deg` }],
          }}
        />
      ))}
      {items.map((item, index) =>
        item.kind === 'bean' ? (
          <Bean item={item} key={`bean-${index}`} />
        ) : (
          <Droplet item={item} key={`droplet-${index}`} />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
});
