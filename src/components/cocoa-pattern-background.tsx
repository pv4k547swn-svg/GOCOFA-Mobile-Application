import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { DimensionValue } from 'react-native';

type CocoaPatternTone = 'light' | 'dark';
type CocoaPatternVariant = 'dashboard' | 'marketplace';
type PatternKind = 'pod' | 'bean' | 'droplet';
type PatternInk = 'pod' | 'bean' | 'droplet' | 'gold' | 'leaf';

type Position = {
  top?: DimensionValue;
  right?: DimensionValue;
  bottom?: DimensionValue;
  left?: DimensionValue;
};

type PatternItem = Position & {
  kind: PatternKind;
  ink: PatternInk;
  size: number;
  opacity: number;
  rotation: number;
  outline?: boolean;
};

type PatternPalette = Record<PatternInk, string> & {
  seam: string;
};

type Halo = Position & {
  size: number;
  ink: PatternInk;
  opacity: number;
  ring?: boolean;
};

const palettes: Record<CocoaPatternTone, PatternPalette> = {
  light: {
    pod: '#5A3520',
    bean: '#4A2C1A',
    droplet: '#9A5D35',
    gold: '#C8923C',
    leaf: '#2F6B4F',
    seam: '#F6E6D2',
  },
  dark: {
    pod: '#D7A36C',
    bean: '#C98950',
    droplet: '#E3B67E',
    gold: '#EAC47E',
    leaf: '#83C79A',
    seam: '#0B1220',
  },
};

const halos: Halo[] = [
  { size: 320, top: '-16%', left: '-24%', ink: 'droplet', opacity: 0.06 },
  { size: 230, top: '24%', right: '-24%', ink: 'gold', opacity: 0.05 },
  { size: 360, bottom: '-20%', left: '-22%', ink: 'pod', opacity: 0.04 },
  { size: 240, bottom: '16%', right: '-22%', ink: 'leaf', opacity: 0.04 },
  { size: 180, top: '12%', right: '10%', ink: 'gold', opacity: 0.07, ring: true },
  { size: 150, bottom: '18%', left: '13%', ink: 'pod', opacity: 0.07, ring: true },
];

const dashboardItems: PatternItem[] = [
  // Top edge: cocoa pods and beans frame the heading without competing with it.
  { kind: 'pod', top: '3%', left: '-3%', size: 58, ink: 'pod', opacity: 0.1, rotation: -22 },
  { kind: 'bean', top: '8%', left: '13%', size: 17, ink: 'bean', opacity: 0.13, rotation: 24 },
  { kind: 'droplet', top: '5%', left: '22%', size: 9, ink: 'gold', opacity: 0.22, rotation: 20 },
  { kind: 'pod', top: '5%', right: '-2%', size: 44, ink: 'droplet', opacity: 0.09, rotation: 20 },
  { kind: 'bean', top: '14%', right: '13%', size: 19, ink: 'pod', opacity: 0.1, rotation: -30 },
  { kind: 'droplet', top: '18%', right: '4%', size: 12, ink: 'gold', opacity: 0.2, rotation: -16 },

  // Side rails keep the pattern present while scrolling.
  { kind: 'bean', top: '31%', left: '-1%', size: 26, ink: 'bean', opacity: 0.09, rotation: 34 },
  { kind: 'droplet', top: '39%', left: '5%', size: 10, ink: 'gold', opacity: 0.2, rotation: 18 },
  { kind: 'pod', top: '44%', right: '-4%', size: 38, ink: 'pod', opacity: 0.07, rotation: 15, outline: true },
  { kind: 'bean', top: '55%', right: '2%', size: 22, ink: 'droplet', opacity: 0.11, rotation: -24 },
  { kind: 'droplet', top: '62%', left: '7%', size: 9, ink: 'droplet', opacity: 0.18, rotation: -22 },

  // Bottom edge closes the composition like a cocoa harvest border.
  { kind: 'pod', bottom: '8%', left: '-3%', size: 48, ink: 'droplet', opacity: 0.08, rotation: 28 },
  { kind: 'bean', bottom: '15%', left: '11%', size: 18, ink: 'pod', opacity: 0.11, rotation: -28 },
  { kind: 'droplet', bottom: '13%', right: '8%', size: 11, ink: 'gold', opacity: 0.2, rotation: 22 },
  { kind: 'pod', bottom: '-2%', right: '-3%', size: 54, ink: 'pod', opacity: 0.09, rotation: -18 },
  { kind: 'bean', bottom: '5%', right: '18%', size: 20, ink: 'bean', opacity: 0.09, rotation: 38 },
  { kind: 'droplet', bottom: '5%', left: '24%', size: 8, ink: 'droplet', opacity: 0.2, rotation: -18, outline: true },
];

const marketplaceItems: PatternItem[] = [
  // A fuller harvest arrangement for the customer-facing catalogue.
  { kind: 'pod', top: '2%', left: '-4%', size: 64, ink: 'pod', opacity: 0.1, rotation: -24 },
  { kind: 'bean', top: '9%', left: '11%', size: 18, ink: 'bean', opacity: 0.14, rotation: 26 },
  { kind: 'droplet', top: '4%', left: '20%', size: 9, ink: 'gold', opacity: 0.22, rotation: 22 },
  { kind: 'pod', top: '6%', right: '-3%', size: 50, ink: 'droplet', opacity: 0.09, rotation: 18 },
  { kind: 'bean', top: '15%', right: '11%', size: 18, ink: 'pod', opacity: 0.11, rotation: -28 },
  { kind: 'droplet', top: '19%', right: '4%', size: 13, ink: 'gold', opacity: 0.22, rotation: -14 },

  { kind: 'bean', top: '29%', left: '-2%', size: 27, ink: 'bean', opacity: 0.1, rotation: 32 },
  { kind: 'pod', top: '35%', left: '-5%', size: 42, ink: 'pod', opacity: 0.08, rotation: 8, outline: true },
  { kind: 'droplet', top: '41%', left: '6%', size: 10, ink: 'gold', opacity: 0.2, rotation: 20 },
  { kind: 'pod', top: '42%', right: '-4%', size: 40, ink: 'droplet', opacity: 0.08, rotation: -16 },
  { kind: 'bean', top: '52%', right: '3%', size: 23, ink: 'pod', opacity: 0.12, rotation: -32 },
  { kind: 'droplet', top: '60%', left: '6%', size: 9, ink: 'droplet', opacity: 0.18, rotation: -22 },
  { kind: 'bean', top: '66%', left: '-1%', size: 22, ink: 'droplet', opacity: 0.09, rotation: 24 },

  { kind: 'pod', bottom: '9%', left: '-3%', size: 50, ink: 'pod', opacity: 0.08, rotation: 30 },
  { kind: 'bean', bottom: '16%', left: '12%', size: 19, ink: 'bean', opacity: 0.12, rotation: -26 },
  { kind: 'droplet', bottom: '13%', right: '9%', size: 11, ink: 'gold', opacity: 0.2, rotation: 22 },
  { kind: 'pod', bottom: '-2%', right: '-4%', size: 58, ink: 'droplet', opacity: 0.09, rotation: -20 },
  { kind: 'bean', bottom: '5%', right: '18%', size: 21, ink: 'pod', opacity: 0.1, rotation: 36 },
  { kind: 'droplet', bottom: '4%', left: '25%', size: 8, ink: 'droplet', opacity: 0.2, rotation: -18, outline: true },
];

function positionStyle(item: Position) {
  return {
    position: 'absolute' as const,
    top: item.top,
    right: item.right,
    bottom: item.bottom,
    left: item.left,
  };
}

function Pod({ item, palette }: { item: PatternItem; palette: PatternPalette }) {
  const { size, opacity, rotation, outline } = item;
  const color = palette[item.ink];

  return (
    <View style={[positionStyle(item), { opacity, transform: [{ rotate: `${rotation}deg` }] }]}>
      <View
        style={{
          width: size,
          height: size * 1.55,
          borderRadius: size * 0.78,
          borderWidth: outline ? Math.max(1.2, size * 0.045) : 0,
          borderColor: color,
          backgroundColor: outline ? 'transparent' : color,
        }}>
        <View
          style={{
            position: 'absolute',
            top: size * 0.16,
            left: size * 0.5 - Math.max(0.7, size * 0.025),
            width: Math.max(1.2, size * 0.05),
            height: size * 1.2,
            borderRadius: size,
            backgroundColor: palette.seam,
            opacity: 0.52,
          }}
        />
        <View
          style={{
            position: 'absolute',
            top: -size * 0.14,
            left: size * 0.41,
            width: size * 0.18,
            height: size * 0.3,
            borderTopLeftRadius: size * 0.2,
            borderBottomRightRadius: size * 0.2,
            backgroundColor: palette.leaf,
            opacity: 0.9,
            transform: [{ rotate: '-18deg' }],
          }}
        />
      </View>
    </View>
  );
}

function Bean({ item, palette }: { item: PatternItem; palette: PatternPalette }) {
  const { size, opacity, rotation, outline } = item;
  const color = palette[item.ink];

  return (
    <View style={[positionStyle(item), { opacity, transform: [{ rotate: `${rotation}deg` }] }]}>
      <View
        style={{
          width: size,
          height: size * 1.4,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: size * 0.5,
          borderWidth: outline ? Math.max(1, size * 0.06) : 0,
          borderColor: color,
          backgroundColor: outline ? 'transparent' : color,
        }}>
        <View
          style={{
            width: Math.max(1.2, size * 0.08),
            height: size * 0.85,
            borderRadius: size,
            backgroundColor: palette.seam,
            opacity: 0.52,
            transform: [{ rotate: '14deg' }],
          }}
        />
      </View>
    </View>
  );
}

function Droplet({ item, palette }: { item: PatternItem; palette: PatternPalette }) {
  const { size, opacity, rotation, outline } = item;
  const color = palette[item.ink];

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

export const CocoaPatternBackground = memo(function CocoaPatternBackground({
  tone = 'light',
  variant = 'dashboard',
}: {
  tone?: CocoaPatternTone;
  variant?: CocoaPatternVariant;
}) {
  const palette = palettes[tone];
  const items = variant === 'marketplace' ? marketplaceItems : dashboardItems;
  const toneOpacity = tone === 'dark' ? 0.6 : 1;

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
            borderWidth: halo.ring ? 1.5 : 0,
            borderColor: palette[halo.ink],
            backgroundColor: halo.ring ? 'transparent' : palette[halo.ink],
            opacity: halo.opacity * toneOpacity,
          }}
        />
      ))}
      {items.map((item, index) => {
        if (item.kind === 'pod') {
          return <Pod item={item} key={`pod-${index}`} palette={palette} />;
        }
        if (item.kind === 'bean') {
          return <Bean item={item} key={`bean-${index}`} palette={palette} />;
        }
        return <Droplet item={item} key={`droplet-${index}`} palette={palette} />;
      })}
    </View>
  );
});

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
