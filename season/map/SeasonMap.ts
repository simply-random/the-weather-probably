import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { createPlacePinElement, createUserLocationElement } from '../../src/map/mapMarkers';
import { FieldLayer } from '../../src/weather/fieldGl';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import type { WeatherGrid } from '../../src/weather/types';
import { MAP_STYLES, type Theme } from '../../src/weather/units';
import { seasonRampTexels } from '../data/ramps';
import type { SeasonVar } from '../types';

const DEFAULT_VIEW = { lon: -40, lat: 28, zoom: 2.2 };
const FIELD_LAYER_ID = 'tsp-tercile-field';
const USDM_SRC_ID = 'tsp-usdm';
const USDM_FILL_ID = 'tsp-usdm-fill';
const CPC_SRC_ID = 'tsp-cpc';
const CPC_FILL_ID = 'tsp-cpc-fill';
const CPC_LINE_ID = 'tsp-cpc-line';
const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

export type MapFieldKind = SeasonVar | 'sst' | 'soil' | 'past30';

export interface SeasonMapHandlers {
  onTap: (lon: number, lat: number) => void;
  onCpcTap?: (label: string) => void;
  onHover?: (lon: number, lat: number) => void;
  onHoverEnd?: () => void;
}

/**
 * MapLibre GL + WebGL2 FieldLayer + GeoJSON overlay map for The Season, Probably.
 */
export class SeasonMap {
  readonly map: maplibregl.Map;
  private readonly field = new FieldLayer(FIELD_LAYER_ID);
  private theme: Theme;
  private styleReady = false;
  private pin: maplibregl.Marker | null = null;
  private userLocation: maplibregl.Marker | null = null;
  private pending: { grid: WeatherGrid; values: Float32Array; kind: MapFieldKind } | null = null;
  private usdmData: FeatureCollection | null = null;
  private cpcData: FeatureCollection | null = null;

  constructor(container: HTMLElement, theme: Theme, handlers: SeasonMapHandlers) {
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
    this.field.setOpacity(0.78);

    this.map.on('style.load', () => {
      this.styleReady = true;
      this.attachLayers();
    });

    this.map.on('load', () => {
      this.styleReady = true;
      this.attachLayers();
    });

    this.map.on('click', (e) => {
      if (handlers.onCpcTap && this.map.getLayer(CPC_FILL_ID)) {
        const hits = this.map.queryRenderedFeatures(e.point, { layers: [CPC_FILL_ID] });
        const label = hits[0]?.properties?.name;
        if (typeof label === 'string' && label.trim()) {
          handlers.onCpcTap(`CPC: ${label.trim()}`);
        }
      }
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
      this.field.setRamp(seasonRampTexels(this.pending.kind));
      this.field.setField(this.pending.grid, [this.pending.values]);
    }

    // US Drought Monitor overlay (D0..D4 yellow -> dark maroon)
    if (!this.map.getSource(USDM_SRC_ID)) {
      this.map.addSource(USDM_SRC_ID, { type: 'geojson', data: this.usdmData ?? EMPTY_FC });
      this.map.addLayer(
        {
          id: USDM_FILL_ID,
          type: 'fill',
          source: USDM_SRC_ID,
          paint: {
            'fill-color': [
              'match',
              ['get', 'DM'],
              0, '#fef08a',
              1, '#fcd34d',
              2, '#f97316',
              3, '#dc2626',
              4, '#7f1d1d',
              '#f59e0b',
            ],
            'fill-opacity': 0.55,
          },
        },
        firstSymbol,
      );
    }

    // NOAA CPC official outlook cross-check overlay
    if (!this.map.getSource(CPC_SRC_ID)) {
      this.map.addSource(CPC_SRC_ID, { type: 'geojson', data: this.cpcData ?? EMPTY_FC });
      this.map.addLayer(
        {
          id: CPC_FILL_ID,
          type: 'fill',
          source: CPC_SRC_ID,
          paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.14 },
        },
        firstSymbol,
      );
      this.map.addLayer(
        {
          id: CPC_LINE_ID,
          type: 'line',
          source: CPC_SRC_ID,
          paint: { 'line-color': '#f59e0b', 'line-width': 2.2, 'line-dasharray': [3, 2] },
        },
        firstSymbol,
      );
    }
  }

  setField(grid: WeatherGrid, values: Float32Array, kind: MapFieldKind): void {
    this.pending = { grid, values, kind };
    this.field.setRamp(seasonRampTexels(kind));
    this.field.setField(grid, [values]);
    if (this.styleReady && !this.map.getLayer(FIELD_LAYER_ID)) {
      this.attachLayers();
    }
    this.map.triggerRepaint();
  }

  clearField(): void {
    this.pending = null;
    this.field.clearField();
  }

  setUsdm(data: FeatureCollection | null): void {
    this.usdmData = data;
    const src = this.map.getSource(USDM_SRC_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data ?? EMPTY_FC);
  }

  setCpc(data: FeatureCollection | null): void {
    this.cpcData = data;
    const src = this.map.getSource(CPC_SRC_ID) as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(data ?? EMPTY_FC);
  }

  setTheme(theme: Theme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.styleReady = false;
    this.map.setStyle(MAP_STYLES[theme].url);
  }

  setPin(lon: number, lat: number): void {
    if (!this.pin) {
      const el = createPlacePinElement();
      this.pin = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([lon, lat]).addTo(this.map);
    } else {
      this.pin.setLngLat([lon, lat]);
    }
  }

  clearPin(): void {
    this.pin?.remove();
    this.pin = null;
  }

  setUserLocation(loc: { lon: number; lat: number } | null): void {
    if (!loc) {
      this.userLocation?.remove();
      this.userLocation = null;
      return;
    }
    if (!this.userLocation) {
      const el = createUserLocationElement();
      this.userLocation = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([loc.lon, loc.lat])
        .addTo(this.map);
    } else {
      this.userLocation.setLngLat([loc.lon, loc.lat]);
    }
  }

  flyTo(lon: number, lat: number, zoom = 4.2): void {
    this.map.flyTo({ center: [lon, lat], zoom: Math.max(this.map.getZoom(), zoom), duration: 700 });
  }

  zoomBy(delta: 1 | -1): void {
    this.map.zoomTo(this.map.getZoom() + delta, { duration: 220 });
  }

  destroy(): void {
    this.pin?.remove();
    this.userLocation?.remove();
    this.map.remove();
  }
}
