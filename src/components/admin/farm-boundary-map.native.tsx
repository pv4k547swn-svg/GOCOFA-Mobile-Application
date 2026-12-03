import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/app-text';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import type { FarmBoundaryMapProps } from './farm-boundary-map.types';

const defaultCenter = { latitude: 8.4657, longitude: -13.2317 };
const openStreetMapTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
type FarmBoundaryMapState = Pick<FarmBoundaryMapProps, 'points' | 'editable' | 'center'>;

function createMapHtml(initialState: FarmBoundaryMapState, initialCenter: {
  latitude: number;
  longitude: number;
}) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
    crossorigin=""
  >
  <style>
    html, body, #map { width: 100%; height: 100%; margin: 0; padding: 0; }
    body { overflow: hidden; }
    #map-status {
      position: absolute;
      z-index: 1000;
      top: 8px;
      left: 8px;
      right: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.94);
      color: #17243A;
      font: 13px sans-serif;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="map-status">Loading OpenStreetMap...</div>
  <script
    src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
    crossorigin=""
  ></script>
  <script>
    (function () {
      var status = document.getElementById('map-status');
      if (!window.L) {
        status.textContent = 'Map unavailable. GPS capture is still available.';
        return;
      }

      var initialState = ${JSON.stringify(initialState)};
      var map = L.map('map').setView(
        [${initialCenter.latitude}, ${initialCenter.longitude}],
        14
      );
      var overlays = L.layerGroup().addTo(map);
      var currentState = initialState;
      var tilesLoaded = false;
      var tiles = L.tileLayer(${JSON.stringify(openStreetMapTileUrl)}, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      });

      tiles.on('tileload', function () {
        tilesLoaded = true;
        status.style.display = 'none';
      });
      tiles.on('tileerror', function () {
        if (!tilesLoaded) {
          status.textContent = 'Map tiles unavailable. GPS capture is still available.';
          status.style.display = 'block';
        }
      });
      tiles.addTo(map);

      function getAnchor(state) {
        return state.center || state.points[0] || null;
      }

      function updateFarmMap(nextState) {
        var oldAnchor = getAnchor(currentState);
        var nextAnchor = getAnchor(nextState);
        currentState = nextState;

        if (
          nextAnchor &&
          (!oldAnchor ||
            oldAnchor.latitude !== nextAnchor.latitude ||
            oldAnchor.longitude !== nextAnchor.longitude)
        ) {
          map.setView(
            [nextAnchor.latitude, nextAnchor.longitude],
            Math.max(map.getZoom(), 14)
          );
        }

        overlays.clearLayers();
        if (nextState.points.length >= 3) {
          L.polygon(
            nextState.points.map(function (point) {
              return [point.latitude, point.longitude];
            }),
            {
              color: '#123C91',
              fillColor: '#123C91',
              fillOpacity: 0.22,
              weight: 3
            }
          ).addTo(overlays);
        }
        nextState.points.forEach(function (point, index) {
          L.circleMarker([point.latitude, point.longitude], {
            radius: 7,
            color: '#123C91',
            fillColor: '#FFFFFF',
            fillOpacity: 1,
            weight: 3
          })
            .bindTooltip(String(index + 1), { permanent: true, direction: 'top' })
            .addTo(overlays);
        });
      }

      window.updateFarmMap = updateFarmMap;
      map.on('click', function (event) {
        if (currentState.editable && window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(
            JSON.stringify({
              type: 'point',
              latitude: event.latlng.lat,
              longitude: event.latlng.lng
            })
          );
        }
      });
      updateFarmMap(initialState);
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'ready' }));
      window.requestAnimationFrame(function () {
        map.invalidateSize();
      });
    })();
  </script>
</body>
</html>`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function FarmBoundaryMap({ points, editable, center, onAddPoint }: FarmBoundaryMapProps) {
  const webViewRef = useRef<WebView<object>>(null);
  const [isMapReady, setIsMapReady] = useState(false);
  const [hasLoadError, setHasLoadError] = useState(false);
  const initialState = { points, editable, center };
  const [source] = useState(() => ({
    html: createMapHtml(initialState, center ?? points[0] ?? defaultCenter),
  }));
  const mapState = JSON.stringify({ points, editable, center });

  useEffect(() => {
    if (isMapReady) {
      webViewRef.current?.injectJavaScript(`window.updateFarmMap(${mapState}); true;`);
    }
  }, [isMapReady, mapState]);

  const handleMessage = (event: WebViewMessageEvent) => {
    let message: unknown;
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch (error) {
      console.warn('Unable to parse a farm map message.', error);
      return;
    }
    if (!isRecord(message)) {
      console.warn('Received an unexpected farm map message.');
      return;
    }
    if (message.type === 'ready') {
      setIsMapReady(true);
      return;
    }
    if (message.type !== 'point') {
      console.warn('Received an unsupported farm map message.');
      return;
    }
    if (
      typeof message.latitude === 'number' &&
      Number.isFinite(message.latitude) &&
      message.latitude >= -90 &&
      message.latitude <= 90 &&
      typeof message.longitude === 'number' &&
      Number.isFinite(message.longitude) &&
      message.longitude >= -180 &&
      message.longitude <= 180
    ) {
      onAddPoint({ latitude: message.latitude, longitude: message.longitude });
    } else {
      console.warn('Received invalid farm map coordinates.');
    }
  };

  return (
    <View style={styles.container}>
      <WebView<object>
        ref={webViewRef}
        originWhitelist={['*']}
        onError={() => setHasLoadError(true)}
        onMessage={handleMessage}
        scrollEnabled={false}
        source={source}
        style={styles.webView}
        userAgent="GOCOFA-Mobile/1.0 (+https://connectsierraleone.com)"
      />
      {hasLoadError && (
        <View style={styles.error}>
          <Text style={styles.errorText}>
            Map unavailable. GPS capture is still available.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 280,
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: '#EEF3FB',
  },
  webView: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  error: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  errorText: {
    color: '#17243A',
    fontSize: 13,
  },
});
