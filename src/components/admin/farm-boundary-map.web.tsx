import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';

import type { FarmBoundaryMapProps } from './farm-boundary-map.types';

export function FarmBoundaryMap({ points, editable, center }: FarmBoundaryMapProps) {
  const mapCenter = center ?? points[0];
  const mapUrl = mapCenter
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${mapCenter.longitude - 0.01},${mapCenter.latitude - 0.01},${mapCenter.longitude + 0.01},${mapCenter.latitude + 0.01}&layer=mapnik&marker=${mapCenter.latitude},${mapCenter.longitude}`
    : null;

  return (
    <View style={styles.container}>
      {mapUrl && (
        <iframe
          loading="lazy"
          src={mapUrl}
          style={styles.map}
          title="OpenStreetMap GPS location"
        />
      )}
      {!mapUrl && <Text style={styles.title}>Capture GPS to show the map</Text>}
      <Text style={styles.description}>
        {editable
          ? 'Capture GPS points while walking the farm boundary. Map taps are available in the mobile app.'
          : `${points.length} GPS boundary points recorded.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: '#EEF3FB',
  },
  map: {
    width: '100%',
    height: 280,
    borderWidth: 0,
  },
  title: {
    color: '#17243A',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  description: {
    color: '#68758A',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
});
