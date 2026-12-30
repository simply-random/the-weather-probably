import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { createPlacePinElement, createUserLocationElement } from '../../src/map/mapMarkers';
import { FieldLayer } from '../../src/weather/fieldGl';
import type { WeatherGrid } from '../../src/weather/types';
import { MAP_STYLES, type Theme } from '../../src/weather/units';
import { climateRampTexels } from '../data/ramps';
import type { ClimateMapLayer } from '../types';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const DEFAULT_VIEW = { lon: -30, lat: 24, zoom: 2.0 };
const FIELD_LAYER_ID = 'tcp-climate-field';
const ANALOG_SRC_ID = 'tcp-analog-line';
const ANALOG_LINE_ID = 'tcp-analog-line-layer';
const ANALOG_DOT_ID = 'tcp-analog-dot-layer';
const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

export interface ClimateMapHandlers {
  onTap: (lon: number, lat: number) => void;
  onHover?: (lon: number, lat: number) => void;
  onHoverEnd?: () => void;
}

export class ClimateMap {
  readonly map: maplibregl.Map;
  private readonly field = new FieldLayer(FIELD_LAYER_ID);
  private theme: Theme;
  private styleReady = false;
  private pin: maplibregl.Marker | null = null;
  private userLocation: maplibregl.Marker | null = null;
  private pending: { grid: WeatherGrid; values: Float32Array; layer: ClimateMapLayer } | null = null;
  private analogGeo: FeatureCollection = EMPTY_FC;

  constructor(container: HTMLElement, theme: Theme, handlers: ClimateMapHandlers) {
    this.theme = theme;
    this.map = new maplibregl.Map({
      container,
      style: MAP_STYLES[theme].url,
      center: [DEFAULT_VIEW.lon, DEFAULT_VIEW.lat],
      zoom: DEFAULT_VIEW.zoom,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });

    this.map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    this.field.setOpacity(0.76);

    const onReady = () => {
      this.styleReady = true;
      this.attachLayers();
    };
    this.map.on('style.load', onReady);
    this.map.on('load', onReady);

    this.map.on('click', (e) => {
      const lon = ((e.lngLat.lng + 540) % 360) - 180;
      const lat = Math.max(-85, Math.min(85, e.lngLat.lat));
      handlers.onTap(lon, lat);
    });

    this.map.on('mousemove', (e) => {
      if (!handlers.onHover) return;
      const lon = ((e.lngLat.lng + 540) % 360) - 180;
      const lat = Math.max(-85, Math.min(85, e.lngLat.lat));
      handlers.onHover(lon, lat);
    });

    this.map.on('mouseout', () => {
      handlers.onHoverEnd?.();
    });
  }

  private attachLayers(): void {
    if (!this.styleReady) return;
    const style = this.map.getStyle();
    if (!style) return;
    const firstSymbol = style.layers?.find((l) => l.type === 'symbol')?.id;

    if (!this.map.getLayer(FIELD_LAYER_ID)) {
      this.map.addLayer(this.field, firstSymbol);
    }
    if (this.pending) {
      this.field.setRamp(climateRampTexels(this.pending.layer));
      this.field.setField(this.pending.grid, [this.pending.values]);
    }

    if (!this.map.getSource(ANALOG_SRC_ID)) {
      this.map.addSource(ANALOG_SRC_ID, { type: 'geojson', data: this.analogGeo });
      this.map.addLayer({
        id: ANALOG_LINE_ID,
        type: 'line',
        source: ANALOG_SRC_ID,
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': '#f97316',
          'line-width': 2.5,
          'line-dasharray': [3, 2],
          'line-opacity': 0.9,
        },
      });
      this.map.addLayer({
        id: ANALOG_DOT_ID,
        type: 'circle',
        source: ANALOG_SRC_ID,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': 6,
          'circle-color': '#f97316',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2,
        },
      });
    }
  }

  setField(grid: WeatherGrid, values: Float32Array, layer: ClimateMapLayer): void {
    this.pending = { grid, values, layer };
    if (!this.styleReady) return;
    if (!this.map.getLayer(FIELD_LAYER_ID)) {
      this.attachLayers();
    }
    this.field.setRamp(climateRampTexels(layer));
    this.field.setField(grid, [values]);
    this.map.triggerRepaint();
  }

  setAnalogLink(from: { lon: number; lat: number } | null, to: { lon: number; lat: number; name: string } | null): void {
    if (!from || !to) {
      this.analogGeo = EMPTY_FC;
    } else {
      this.analogGeo = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [from.lon, from.lat],
                [to.lon, to.lat],
              ],
            },
          },
          {
            type: 'Feature',
            properties: { name: to.name },
            geometry: {
              type: 'Point',
              coordinates: [to.lon, to.lat],
            },
          },
        ],
      };
    }
    const src = this.map.getSource(ANALOG_SRC_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(this.analogGeo);
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.styleReady = false;
    this.map.setStyle(MAP_STYLES[theme].url);
  }

  setPin(lon: number, lat: number): void {
    if (!this.pin) {
      this.pin = new maplibregl.Marker({ element: createPlacePinElement(), anchor: 'bottom' })
        .setLngLat([lon, lat])
        .addTo(this.map);
    } else {
      this.pin.setLngLat([lon, lat]);
    }
  }

  clearPin(): void {
    this.pin?.remove();
    this.pin = null;
  }

  setUserLocation(lon: number, lat: number): void {
    if (!this.userLocation) {
      this.userLocation = new maplibregl.Marker({ element: createUserLocationElement(), anchor: 'center' })
        .setLngLat([lon, lat])
        .addTo(this.map);
    } else {
      this.userLocation.setLngLat([lon, lat]);
    }
  }

  flyTo(lon: number, lat: number, zoom?: number): void {
    this.map.easeTo({
      center: [lon, lat],
      zoom: zoom ?? Math.max(this.map.getZoom(), 4.2),
      duration: 600,
    });
  }

  zoomBy(delta: 1 | -1): void {
    this.map.easeTo({ zoom: this.map.getZoom() + delta, duration: 220 });
  }

  destroy(): void {
    this.pin?.remove();
    this.userLocation?.remove();
    this.map.remove();
  }
}
