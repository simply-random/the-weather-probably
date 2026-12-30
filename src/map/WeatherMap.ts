import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { cityName, currentLanguage, t } from '../i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import { isDesktop, isSideways, PANEL_WIDTH, sidewaysCard } from '../state/useDesktop';
import { MAP_CITIES } from '../weather/cities';
import { FieldLayer } from '../weather/fieldGl';
import type { FrontChart, FrontKind } from '../weather/fronts';
import type { IsobarData } from '../weather/isobars';
import type { NwsAlertProperties, NwsAlertsCollection, RadarFrame } from '../weather/overlays';
import { SATELLITES, satelliteTime, type SatelliteFrame } from '../weather/satellite';
import { COAST_COLOURS, type StormPoint, type Storms } from '../weather/storms';
import { rampOf, rampTexels } from '../weather/ramps';
import type { DecodedField } from '../weather/types';
import { MAP_STYLES, type Theme } from '../weather/units';
import { WindParticles } from '../weather/windParticles';
import { FRONT_COLOURS, FRONT_SHAPES, frontIcon, ICON_SCALE } from './frontIcons';
import { createPlacePinElement, createUserLocationElement } from './mapMarkers';

const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };
const FIELD_LAYER_ID = 'twp-weather-field';
const RADAR_ID = 'live-radar';
const ALERTS_SRC_ID = 'nws-alerts';
const ALERTS_FILL_ID = 'nws-alerts-fill';
const ALERTS_LINE_ID = 'nws-alerts-outline';
const ISO_LINES_SRC_ID = 'isobars-lines';
const ISO_LINES_ID = 'isobars-line';
const ISO_LABELS_ID = 'isobars-label';
const ISO_CENTERS_SRC_ID = 'isobars-centers';
const ISO_CENTERS_ID = 'isobars-centers-label';
const FRONTS_SRC_ID = 'fronts';
const FRONTS_CASING_ID = 'fronts-casing';
const FRONTS_LINE_ID = 'fronts-line';
const FRONTS_DASH_ID = 'fronts-dash';
const FRONTS_ICONS_ID = 'fronts-icons';
const OUTLINE_CASING_ID = 'outline-casing';
const OUTLINE_IDS = { shore: 'outline-shore', states: 'outline-states', countries: 'outline-countries', disputed: 'outline-disputed' };
const VALUES_ID = 'grid-values';
/** Start of the ids of satellite pictures: one source and layer for each time and satellite. */
const SATELLITE_ID = 'sat-';
const STORM_IDS = {
  cone: 'storm-cone', coneEdge: 'storm-cone-edge', past: 'storm-past', track: 'storm-track', warnings: 'storm-warnings',
  points: 'storm-points', marks: 'storm-marks', names: 'storm-names',
};
/** Pixels around a finger in which a storm's dot counts as tapped. */
const STORM_REACH = 14;
/** Columns of the value grid around the world at zoom 0: about 73 pixels apart, and it meets itself at 180°. */
const VALUE_COLUMNS = 7;
const OWN_LAYERS = new Set([
  FIELD_LAYER_ID,
  RADAR_ID,
  OUTLINE_CASING_ID,
  ...Object.values(OUTLINE_IDS),
  ALERTS_FILL_ID,
  ALERTS_LINE_ID,
  ISO_LINES_ID,
  ISO_LABELS_ID,
  ISO_CENTERS_ID,
  FRONTS_CASING_ID,
  FRONTS_LINE_ID,
  FRONTS_DASH_ID,
  FRONTS_ICONS_ID,
  VALUES_ID,
  ...Object.values(STORM_IDS),
]);
/** RainViewer serves "Zoom Level Not Supported" images beyond this; MapLibre upscales instead. */
const RAINVIEWER_MAX_ZOOM = 7;
const DEFAULT_VIEW = { lon: -95, lat: 38.5, zoom: 3.8 };

export interface MapHandlers {
  onTap: (lon: number, lat: number) => void;
  onAlertTap: (alert: NwsAlertProperties | null) => void;
  onStormTap: (point: StormPoint | null) => void;
  onCityTap: (city: { name: string; lon: number; lat: number }) => void;
  onZoom: (zoom: number) => void;
  onRadarError: () => void;
  onSatelliteError: () => void;
}

export interface MapOptions {
  theme: Theme;
  tilted: boolean;
}

/**
 * Everything drawn on the map. Setters can be called at any time: each keeps its value and draws it once the style is
 * ready, and again after a theme change replaces the style.
 */
export class WeatherMap {
  readonly map: maplibregl.Map;
  private readonly canvas: HTMLCanvasElement;
  private readonly handlers: MapHandlers;
  private readonly field = new FieldLayer(FIELD_LAYER_ID);
  private particles: WindParticles | null = null;
  private theme: Theme;
  private wind: DecodedField | null = null;
  private isobars: IsobarData | null = null;
  private alerts: NwsAlertsCollection | null = null;
  private fronts: FrontChart['fronts'] | null = null;
  private valueText: ((lon: number, lat: number) => string) | null = null;
  private radar: RadarFrame | null = null;
  private radarShown: RadarFrame | null = null;
  private satellite: SatelliteFrame | null = null;
  private satelliteBusy = false;
  private storms: Storms | null = null;
  private pin: maplibregl.Marker | null = null;
  private userLocation: maplibregl.Marker | null = null;
  private panelWidth = PANEL_WIDTH;
  private badges: Array<{ marker: maplibregl.Marker; el: HTMLButtonElement; city: (typeof MAP_CITIES)[number] }> = [];
  /** The basemap's own label text by layer, to return to it for English. */
  private readonly plainLabels = new Map<string, unknown>();
  private badgeText: ((lon: number, lat: number) => string | null) | null = null;

  constructor(container: HTMLElement, canvas: HTMLCanvasElement, options: MapOptions, handlers: MapHandlers) {
    this.canvas = canvas;
    this.handlers = handlers;
    this.theme = options.theme;
    const map = new maplibregl.Map({
      container,
      style: MAP_STYLES[options.theme].url,
      center: [DEFAULT_VIEW.lon, DEFAULT_VIEW.lat],
      zoom: DEFAULT_VIEW.zoom,
      pitch: options.tilted ? 45 : 0,
      attributionControl: false,
    });
    this.map = map;
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    map.on('load', () => {
      this.attachLayers();
      this.resizeCanvas();
      this.particles = new WindParticles(map, canvas);
      this.particles.setField(this.wind ? [this.wind] : null);
    });
    map.on('style.load', () => {
      this.plainLabels.clear();
      this.attachLayers();
    });
    map.on('resize', () => this.resizeCanvas());
    map.on('moveend', () => {
      if (this.valueText) this.drawValues();
    });
    map.on('zoomend', () => {
      this.drawBadges();
      handlers.onZoom(map.getZoom());
    });
    // The picture before stays until the next one is complete, so that they don't blink
    map.on('idle', () => this.showSatellite());
    // Hidden pictures would download the new view too
    map.on('movestart', () => {
      if (!this.satelliteBusy) this.dropSatellite((time) => time !== this.satellite?.timeMs);
    });
    map.on('error', (e) => {
      const { sourceId = '' } = e as { sourceId?: string };
      // Listening here replaces MapLibre's own logging, so keep other errors visible
      if (sourceId === RADAR_ID) handlers.onRadarError();
      else if (sourceId.startsWith(SATELLITE_ID)) handlers.onSatelliteError();
      else console.error(e.error);
    });
    map.on('click', (e) => this.handleClick(e));
  }

  destroy(): void {
    for (const b of this.badges) b.marker.remove();
    this.badges = [];
    this.pin?.remove();
    this.pin = null;
    this.userLocation?.remove();
    this.userLocation = null;
    this.particles?.destroy();
    this.particles = null;
    this.map.remove();
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.map.setStyle(MAP_STYLES[theme].url);
  }

  /** Redraw all map text in the app's current language. */
  updateLanguage(): void {
    this.drawBadges();
    if (!this.map.getLayer(ISO_CENTERS_ID)) return;
    this.map.setLayoutProperty(ISO_CENTERS_ID, 'text-field', this.pressureLabel());
    this.labelBasemap();
  }

  /** "H" or "L" in the current language above the pressure. */
  private pressureLabel(): maplibregl.ExpressionSpecification {
    const [high, low] = t('highLow').split(' ');
    return ['concat', ['case', ['==', ['get', 'kind'], 'H'], high, low], '\n', ['get', 'label']];
  }

  private labelBasemap(): void {
    const { map } = this;
    const lang = currentLanguage();
    const names = lang === 'zh' ? ['name:zh-Hans', 'name:zh'] : [`name:${lang}`];
    for (const layer of this.basemapLayers()) {
      if (layer.type !== 'symbol') continue;
      if (this.theme === 'dark') {
        // The style's own dark grey is made for a black map, not for one covered in colours
        map.setPaintProperty(layer.id, 'text-color', '#f1f5f9');
        map.setPaintProperty(layer.id, 'text-halo-color', 'rgba(11, 18, 32, 0.9)');
        map.setPaintProperty(layer.id, 'text-halo-width', 1.5);
        map.setPaintProperty(layer.id, 'text-halo-blur', 0);
      }
      const field = this.plainLabels.get(layer.id) ?? layer.layout?.['text-field'];
      if (!JSON.stringify(field ?? '').includes('"name')) continue;
      this.plainLabels.set(layer.id, field);
      const own = field as maplibregl.ExpressionSpecification;
      map.setLayoutProperty(
        layer.id,
        'text-field',
        lang === 'en' ? own : ['coalesce', ...names.map((n): maplibregl.ExpressionSpecification => ['get', n]), own],
      );
    }
  }

  setTilted(tilted: boolean): void {
    this.map.easeTo({ pitch: tilted ? 45 : 0, duration: 350 });
  }

  /** Centre a place in the part of the map that the forecast leaves free: beside the panel, or above the card. */
  goTo(lon: number, lat: number, zoom: number, animate = true): void {
    const offset = this.freeCentre();
    if (animate) this.map.flyTo({ center: [lon, lat], zoom, offset, duration: 900 });
    else this.map.easeTo({ center: [lon, lat], zoom, offset, duration: 0 });
  }

  /** Zoom without moving what is in the middle of the free part of the map. */
  zoomBy(delta: number): void {
    const { clientWidth, clientHeight } = this.map.getContainer();
    const [x, y] = this.freeCentre();
    const around = this.map.unproject([clientWidth / 2 + x, clientHeight / 2 + y]);
    this.map.easeTo({ zoom: Math.round(this.map.getZoom() + delta), around, duration: 300 });
  }

  /** Middle of the part of the map that the forecast leaves free, from the middle of the window. */
  private freeCentre(): [number, number] {
    if (isDesktop()) return [this.panelWidth / 2, -50];
    // Between the card and the buttons, above the time bar
    if (isSideways()) return [Math.round((sidewaysCard(window.innerWidth) - 46) / 2), -75];
    return [0, -Math.round(this.map.getContainer().clientHeight * 0.18)];
  }

  /** Space the panels on the left take, on screens where they are beside the map. */
  setPanelWidth(width: number): void {
    this.panelWidth = width;
  }

  setPin(place: { lon: number; lat: number } | null): void {
    this.pin?.remove();
    this.pin = null;
    if (!place) return;
    const element = createPlacePinElement();
    this.pin = new maplibregl.Marker({ element, anchor: 'bottom' }).setLngLat([place.lon, place.lat]).addTo(this.map);
  }

  setUserLocation(loc: { lon: number; lat: number } | null): void {
    if (!loc) {
      this.userLocation?.remove();
      this.userLocation = null;
      return;
    }
    if (!this.userLocation) {
      const element = createUserLocationElement();
      this.userLocation = new maplibregl.Marker({ element, anchor: 'center' })
        .setLngLat([loc.lon, loc.lat])
        .addTo(this.map);
    } else {
      this.userLocation.setLngLat([loc.lon, loc.lat]);
    }
  }

  setFieldOpacity(opacity: number): void {
    this.field.setOpacity(opacity);
  }

  /** Draw a layer's field, or nothing. */
  setField(layer: string, field: DecodedField | null): void {
    if (!field) {
      this.field.clearField();
      return;
    }
    this.field.setRamp(rampTexels(rampOf(layer)));
    this.field.setField(field.grid, field.fields);
  }

  /** The following hour, blended in by setMix() during playback. */
  setNextField(field: DecodedField | null): void {
    this.field.setNextField(field?.grid ?? null, field?.fields ?? null);
  }

  setMix(mix: number): void {
    this.field.setMix(mix);
  }

  setWind(field: DecodedField | null): void {
    this.wind = field;
    this.particles?.setField(field ? [field] : null);
  }

  setIsobars(data: IsobarData | null): void {
    this.isobars = data;
    this.setSource(ISO_LINES_SRC_ID, data?.lines);
    this.setSource(ISO_CENTERS_SRC_ID, data?.centers);
  }

  setFronts(data: FrontChart['fronts'] | null): void {
    this.fronts = data;
    this.setSource(FRONTS_SRC_ID, data ?? undefined);
  }

  /** Numbers spread over the whole map; `text` returns '' where there is nothing to show. */
  setValues(text: ((lon: number, lat: number) => string) | null): void {
    this.valueText = text;
    this.drawValues();
  }

  /** Points stay put while panning, and reach past the edges so that dragging doesn't uncover a gap. */
  private drawValues(): void {
    const { map, valueText } = this;
    if (!map.getSource(VALUES_ID)) return;
    const features: FeatureCollection['features'] = [];
    if (valueText) {
      const n = VALUE_COLUMNS * 2 ** Math.max(0, Math.round(map.getZoom()));
      const b = map.getBounds();
      const nw = maplibregl.MercatorCoordinate.fromLngLat(b.getNorthWest());
      const se = maplibregl.MercatorCoordinate.fromLngLat(b.getSouthEast());
      const [w, h] = [(se.x - nw.x) / 2, (se.y - nw.y) / 2];
      const first = Math.floor((nw.x - w) * n);
      const last = Math.min(Math.ceil((se.x + w) * n), first + n - 1);
      for (let row = Math.max(0, Math.floor((nw.y - h) * n)); row < Math.min(n, (se.y + h) * n); row += 1) {
        for (let col = first; col <= last; col += 1) {
          const at = new maplibregl.MercatorCoordinate((col + 0.5) / n, (row + 0.5) / n).toLngLat().wrap();
          const label = valueText(at.lng, at.lat);
          if (!label) continue;
          features.push({ type: 'Feature', properties: { label }, geometry: { type: 'Point', coordinates: [at.lng, at.lat] } });
        }
      }
    }
    this.setSource(VALUES_ID, { type: 'FeatureCollection', features });
  }

  setAlerts(data: NwsAlertsCollection | null): void {
    this.alerts = data;
    this.setSource(ALERTS_SRC_ID, data ?? undefined);
  }

  setRadar(frame: RadarFrame | null): void {
    this.radar = frame;
    if (this.map.getLayer(FIELD_LAYER_ID)) this.drawRadar();
  }

  /** Show a satellite picture, or none. `playing` keeps the ones shown before, to come back to. */
  setSatellite(frame: SatelliteFrame | null, playing: boolean): void {
    this.satellite = frame;
    this.satelliteBusy = playing && Boolean(frame);
    if (!this.map.getLayer(FIELD_LAYER_ID)) return;
    if (!frame) {
      this.dropSatellite(() => true);
      return;
    }
    this.prepareSatellite(frame);
    if (this.satelliteReady(frame)) this.showSatellite();
    else this.fadeSatellite(frame, 1);
  }

  /** Start downloading a picture without showing it. */
  prepareSatellite(frame: SatelliteFrame): void {
    const { map } = this;
    if (!map.getLayer(FIELD_LAYER_ID)) return;
    const before = [OUTLINE_CASING_ID, ALERTS_FILL_ID].find((id) => map.getLayer(id)) ?? this.firstLabel();
    const year = new Date(frame.timeMs).getUTCFullYear();
    for (const s of SATELLITES) {
      const id = `${SATELLITE_ID}${frame.timeMs}-${s.id}`;
      if (map.getSource(id)) continue;
      map.addSource(id, {
        type: 'raster',
        tiles: [s.tiles(satelliteTime(frame.timeMs))],
        tileSize: 256,
        maxzoom: s.maxzoom,
        bounds: [s.lon[0], -80, s.lon[1], 80],
        attribution: s.credit === 'nasa'
          ? 'Satellite: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>, NOAA, JMA'
          : `Contains modified EUMETSAT Meteosat data ${year}`,
      });
      map.addLayer(
        { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 0 }, 'raster-fade-duration': 0 } },
        before,
      );
    }
  }

  /** Every picture of this time that the view needs has arrived. */
  satelliteReady(frame: SatelliteFrame): boolean {
    return SATELLITES.every((s) => {
      const id = `${SATELLITE_ID}${frame.timeMs}-${s.id}`;
      return this.map.getSource(id) && this.map.isSourceLoaded(id);
    });
  }

  private satelliteTimes(): number[] {
    const ids = Object.keys(this.map.getStyle()?.sources ?? {}).filter((id) => id.startsWith(SATELLITE_ID));
    return [...new Set(ids.map((id) => Number(id.split('-')[1])))];
  }

  private fadeSatellite({ timeMs }: { timeMs: number }, opacity: number): void {
    for (const s of SATELLITES) {
      const id = `${SATELLITE_ID}${timeMs}-${s.id}`;
      if (this.map.getLayer(id)) this.map.setPaintProperty(id, 'raster-opacity', opacity);
    }
  }

  /** Show the selected picture alone. */
  private showSatellite(): void {
    if (!this.satellite) return;
    this.fadeSatellite(this.satellite, 1);
    for (const timeMs of this.satelliteTimes()) if (timeMs !== this.satellite.timeMs) this.fadeSatellite({ timeMs }, 0);
  }

  private dropSatellite(which: (timeMs: number) => boolean): void {
    if (!this.map.getStyle()) return;
    for (const timeMs of this.satelliteTimes().filter(which)) {
      for (const s of SATELLITES) {
        const id = `${SATELLITE_ID}${timeMs}-${s.id}`;
        if (this.map.getLayer(id)) this.map.removeLayer(id);
        if (this.map.getSource(id)) this.map.removeSource(id);
      }
    }
  }

  setStorms(data: Storms | null): void {
    this.storms = data;
    this.setSource(STORM_IDS.points, data?.points);
    this.setSource(STORM_IDS.track, data?.track);
    this.setSource(STORM_IDS.cone, data?.cone);
    this.setSource(STORM_IDS.warnings, data?.warnings);
    this.setSource(STORM_IDS.past, data?.past);
  }

  /** City value labels; `text` returns null for cities without a value. */
  setBadges(text: ((lon: number, lat: number) => string | null) | null): void {
    this.badgeText = text;
    this.drawBadges();
  }

  private setSource(id: string, data: FeatureCollection | undefined): void {
    (this.map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(data ?? EMPTY_FC);
  }

  private resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
  }

  private handleClick(e: maplibregl.MapMouseEvent): void {
    const { x, y } = e.point;
    const dot = this.storms && this.map.getLayer(STORM_IDS.points)
      ? this.map.queryRenderedFeatures([[x - STORM_REACH, y - STORM_REACH], [x + STORM_REACH, y + STORM_REACH]], {
          layers: [STORM_IDS.points],
        })[0]
      : undefined;
    if (dot) {
      // The copy on the map has lost numbers that aren't known
      const storm = this.storms!.points.features.find(
        ({ properties: p }) => p.name === dot.properties.name && p.ahead === dot.properties.ahead,
      );
      this.handlers.onAlertTap(null);
      this.handlers.onStormTap(storm?.properties ?? null);
      return;
    }
    this.handlers.onStormTap(null);
    const hit = this.alerts && this.map.getLayer(ALERTS_FILL_ID)
      ? this.map.queryRenderedFeatures(e.point, { layers: [ALERTS_FILL_ID] })[0]
      : undefined;
    if (hit) {
      this.handlers.onAlertTap(hit.properties as NwsAlertProperties);
      return;
    }
    this.handlers.onAlertTap(null);
    const { lng, lat } = e.lngLat.wrap();
    this.handlers.onTap(lng, lat);
  }

  private drawBadges(): void {
    if (!this.badges.length && this.badgeText) {
      this.badges = MAP_CITIES.map((city) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'city-badge';
        el.style.display = 'none';
        el.onclick = (ev) => {
          ev.stopPropagation();
          this.handlers.onCityTap({ ...city, name: cityName(city.name) });
        };
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([city.lon, city.lat])
          .addTo(this.map);
        return { marker, el, city };
      });
    }
    const zoom = this.map.getZoom();
    for (const { el, city } of this.badges) {
      const text = zoom >= city.minZoom ? this.badgeText?.(city.lon, city.lat) : null;
      el.style.display = text ? 'flex' : 'none';
      if (text) el.innerHTML = `<span class="cb-val">${text}</span><span class="cb-name">${cityName(city.name)}</span>`;
    }
  }

  /** The radar source exists only while radar is on, so tiles aren't downloaded (or credited) otherwise. */
  private drawRadar(): void {
    const { map, radar: frame } = this;
    const src = map.getSource(RADAR_ID) as maplibregl.RasterTileSource | undefined;
    const shown = src ? this.radarShown : null;
    if (src && frame && shown?.source === frame.source) {
      if (shown.tileUrl !== frame.tileUrl) src.setTiles([frame.tileUrl]);
      this.radarShown = frame;
      return;
    }
    if (map.getLayer(RADAR_ID)) map.removeLayer(RADAR_ID);
    if (src) map.removeSource(RADAR_ID);
    this.radarShown = frame;
    if (!frame) return;
    const isRainViewer = frame.source === 'rainviewer';
    map.addSource(RADAR_ID, {
      type: 'raster',
      tiles: [frame.tileUrl],
      tileSize: 256,
      ...(isRainViewer ? { maxzoom: RAINVIEWER_MAX_ZOOM } : {}),
      attribution: isRainViewer
        ? 'Radar © <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>'
        : 'Radar © IEM/NEXRAD',
    });
    map.addLayer(
      { id: RADAR_ID, type: 'raster', source: RADAR_ID, paint: { 'raster-opacity': 0.78 } },
      [OUTLINE_CASING_ID, ALERTS_FILL_ID].find((id) => map.getLayer(id)) ?? this.firstLabel(),
    );
  }

  private basemapLayers(): maplibregl.LayerSpecification[] {
    return (this.map.getStyle()?.layers ?? []).filter((l) => !OWN_LAYERS.has(l.id) && !l.id.startsWith(SATELLITE_ID));
  }

  /** The dark style has some labels below its roads; weather drawn under those would be crossed by black lines. */
  private raiseLabels(): void {
    const first = this.firstLabel();
    if (!first) return;
    for (const l of this.basemapLayers()) {
      if (l.id === first) break;
      if (l.type === 'symbol') this.map.moveLayer(l.id, first);
    }
  }

  /** Lowest of the labels, which stay on top of the weather. */
  private firstLabel(): string | undefined {
    let first: string | undefined;
    for (const l of this.basemapLayers()) {
      if (l.type !== 'symbol') first = undefined;
      else first ??= l.id;
    }
    return first;
  }

  /**
   * Borders and shores above the weather. The basemap's own lie below it in pale greys, and its light style has no state
   * borders until far zoomed in.
   */
  private addOutlines(beforeId: string | undefined): void {
    const { map } = this;
    const tiles = this.basemapLayers().find((l) => 'source-layer' in l && l['source-layer'] === 'boundary');
    if (!tiles || !('source' in tiles) || typeof tiles.source !== 'string' || map.getLayer(OUTLINE_CASING_ID)) return;
    const isDark = this.theme === 'dark';
    const [line, casing] = isDark ? ['#f1f5f9', 'rgba(11, 18, 32, 0.55)'] : ['#1e293b', 'rgba(255, 255, 255, 0.45)'];
    const width = (far: number, near: number): maplibregl.ExpressionSpecification => [
      'interpolate', ['linear'], ['zoom'], 3, far, 10, near,
    ];
    // Other lines, such as edges of tribal lands, have no level
    const levelIn = (...levels: number[]): maplibregl.ExpressionSpecification => [
      'in', ['get', 'admin_level'], ['literal', levels],
    ];
    const onLand: maplibregl.ExpressionSpecification = ['!=', ['get', 'maritime'], 1];
    const settled: maplibregl.ExpressionSpecification = ['!=', ['get', 'disputed'], 1];
    const add = (
      id: string,
      sourceLayer: 'boundary' | 'water',
      filter: maplibregl.FilterSpecification,
      paint: maplibregl.LineLayerSpecification['paint'],
    ) =>
      map.addLayer(
        {
          id,
          type: 'line',
          source: tiles.source as string,
          'source-layer': sourceLayer,
          filter,
          layout: { 'line-join': 'round' },
          paint,
        },
        beforeId,
      );

    add(OUTLINE_CASING_ID, 'boundary', ['all', levelIn(2, 3, 4), onLand], {
      'line-color': casing,
      'line-width': width(2.2, 4.4),
    });
    add(OUTLINE_IDS.shore, 'water', ['in', ['get', 'class'], ['literal', ['ocean', 'lake']]], {
      'line-color': line,
      // Lakes are fainter: in places there are thousands
      'line-opacity': ['match', ['get', 'class'], 'ocean', 0.75, 0.4],
      'line-width': width(0.7, 1.2),
    });
    add(OUTLINE_IDS.states, 'boundary', ['all', levelIn(3, 4), onLand, settled], {
      'line-color': line,
      'line-opacity': 0.85,
      'line-width': width(1.1, 2),
    });
    add(OUTLINE_IDS.countries, 'boundary', ['all', levelIn(2), onLand, settled], {
      'line-color': line,
      'line-opacity': 0.9,
      'line-width': width(1.7, 3),
    });
    add(OUTLINE_IDS.disputed, 'boundary', ['all', levelIn(2, 3, 4), onLand, ['==', ['get', 'disputed'], 1]], {
      'line-color': line,
      'line-opacity': 0.7,
      'line-width': width(1.2, 2.4),
      'line-dasharray': [2, 2],
    });
  }

  private addStorms(beforeId: string | undefined): void {
    const { map } = this;
    const isDark = this.theme === 'dark';
    const ink = isDark ? '#ffffff' : '#0f172a';
    for (const id of [STORM_IDS.cone, STORM_IDS.past, STORM_IDS.track, STORM_IDS.warnings, STORM_IDS.points]) {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY_FC });
    }
    const line = (id: string, source: string, paint: maplibregl.LineLayerSpecification['paint']) => {
      if (!map.getLayer(id)) map.addLayer({ id, type: 'line', source, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint }, beforeId);
    };
    if (!map.getLayer(STORM_IDS.cone)) {
      map.addLayer(
        { id: STORM_IDS.cone, type: 'fill', source: STORM_IDS.cone, paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.32 } },
        beforeId,
      );
    }
    line(STORM_IDS.coneEdge, STORM_IDS.cone, { 'line-color': ink, 'line-width': 1.4, 'line-opacity': 0.8 });
    line(STORM_IDS.past, STORM_IDS.past, { 'line-color': ink, 'line-width': 1.5, 'line-opacity': 0.6 });
    line(STORM_IDS.track, STORM_IDS.track, { 'line-color': ink, 'line-width': 2, 'line-dasharray': [1, 2] });
    line(STORM_IDS.warnings, STORM_IDS.warnings, {
      'line-color': ['match', ['get', 'tcww'], ...Object.entries(COAST_COLOURS).flat(), '#94a3b8'] as unknown as maplibregl.ExpressionSpecification,
      'line-width': 5,
    });
    if (!map.getLayer(STORM_IDS.points)) {
      map.addLayer(
        {
          id: STORM_IDS.points,
          type: 'circle',
          source: STORM_IDS.points,
          paint: {
            'circle-color': ['get', 'colour'],
            'circle-radius': ['case', ['==', ['get', 'ahead'], 0], 12, 8.5],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        },
        beforeId,
      );
    }
    const marks = (id: string, layout: maplibregl.SymbolLayerSpecification['layout'], filter?: maplibregl.FilterSpecification) => {
      if (map.getLayer(id)) return;
      map.addLayer({
        id,
        type: 'symbol',
        source: STORM_IDS.points,
        ...(filter && { filter }),
        layout: { 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, ...layout },
        paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(11, 18, 32, 0.9)', 'text-halo-width': 1.3 },
      });
    };
    marks(STORM_IDS.marks, { 'text-field': ['get', 'mark'] });
    marks(
      STORM_IDS.names,
      { 'text-field': ['get', 'name'], 'text-size': 14, 'text-anchor': 'bottom', 'text-offset': [0, -1.1] },
      ['==', ['get', 'ahead'], 0],
    );
  }

  /** Add whatever is missing; runs on first load and after every theme change. */
  private attachLayers(): void {
    const { map } = this;
    this.raiseLabels();
    const firstLabel = this.firstLabel();
    const isDark = this.theme === 'dark';
    const addSource = (id: string) => {
      if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY_FC });
    };
    const addLayer = (layer: maplibregl.LayerSpecification, beforeId?: string) => {
      if (!map.getLayer(layer.id)) map.addLayer(layer, beforeId);
    };

    if (!map.getLayer(FIELD_LAYER_ID)) {
      map.addLayer(this.field, firstLabel);
    } else if (!map.getLayer(ALERTS_FILL_ID)) {
      // A theme switch keeps this custom layer but drops the overlays; put it back underneath them
      map.moveLayer(FIELD_LAYER_ID, firstLabel);
    }
    this.drawRadar();
    this.addOutlines(firstLabel);
    if (this.satellite) this.setSatellite(this.satellite, this.satelliteBusy);

    const alertColor: maplibregl.ExpressionSpecification = ['coalesce', ['get', 'color'], '#60a5fa'];
    addSource(ALERTS_SRC_ID);
    addLayer(
      {
        id: ALERTS_FILL_ID,
        type: 'fill',
        source: ALERTS_SRC_ID,
        paint: { 'fill-color': alertColor, 'fill-opacity': 0.25 },
      },
      firstLabel,
    );
    addLayer(
      {
        id: ALERTS_LINE_ID,
        type: 'line',
        source: ALERTS_SRC_ID,
        paint: { 'line-color': alertColor, 'line-width': 2 },
      },
      firstLabel,
    );

    addSource(ISO_LINES_SRC_ID);
    addLayer(
      {
        id: ISO_LINES_ID,
        type: 'line',
        source: ISO_LINES_SRC_ID,
        paint: {
          'line-color': isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(15, 23, 42, 0.45)',
          'line-width': 1.2,
        },
      },
      firstLabel,
    );
    addLayer({
      id: ISO_LABELS_ID,
      type: 'symbol',
      source: ISO_LINES_SRC_ID,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': ['get', 'label'],
        'text-size': 10,
        'text-font': ['Noto Sans Bold'],
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': isDark ? '#e2e8f0' : '#0f172a',
        'text-halo-color': isDark ? 'rgba(11, 18, 32, 0.85)' : 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1.5,
      },
    });
    addSource(ISO_CENTERS_SRC_ID);
    addLayer({
      id: ISO_CENTERS_ID,
      type: 'symbol',
      source: ISO_CENTERS_SRC_ID,
      layout: {
        'text-field': this.pressureLabel(),
        'text-size': 14,
        'text-font': ['Noto Sans Bold'],
        'text-line-height': 1.05,
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': ['case', ['==', ['get', 'kind'], 'H'], '#60a5fa', '#f87171'],
        'text-halo-color': isDark ? 'rgba(11, 18, 32, 0.92)' : 'rgba(255, 255, 255, 0.95)',
        'text-halo-width': 2.2,
      },
    });

    for (const kind of Object.keys(FRONT_SHAPES) as FrontKind[]) {
      if (!map.hasImage(`front-${kind}`)) map.addImage(`front-${kind}`, frontIcon(kind), { pixelRatio: ICON_SCALE });
    }
    addSource(FRONTS_SRC_ID);
    const kindIs = (kind: FrontKind): maplibregl.ExpressionSpecification => ['==', ['get', 'kind'], kind];
    addLayer(
      {
        id: FRONTS_CASING_ID,
        type: 'line',
        source: FRONTS_SRC_ID,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': 'rgba(255, 255, 255, 0.7)', 'line-width': 5 },
      },
      firstLabel,
    );
    addLayer(
      {
        id: FRONTS_LINE_ID,
        type: 'line',
        source: FRONTS_SRC_ID,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': [
            'case',
            kindIs('warm'),
            FRONT_COLOURS.warm,
            kindIs('occluded'),
            FRONT_COLOURS.occluded,
            FRONT_COLOURS.cold,
          ],
          'line-width': 2.5,
        },
      },
      firstLabel,
    );
    addLayer(
      {
        id: FRONTS_DASH_ID,
        type: 'line',
        source: FRONTS_SRC_ID,
        filter: kindIs('stationary'),
        paint: { 'line-color': FRONT_COLOURS.warm, 'line-width': 2.5, 'line-dasharray': [8, 8] },
      },
      firstLabel,
    );
    addLayer(
      {
        id: FRONTS_ICONS_ID,
        type: 'symbol',
        source: FRONTS_SRC_ID,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 48,
          'icon-image': ['concat', 'front-', ['get', 'kind']],
          'icon-keep-upright': false,
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      },
      firstLabel,
    );
    this.addStorms(firstLabel);

    // On top, so that place names make way for the numbers
    addSource(VALUES_ID);
    addLayer({
      id: VALUES_ID,
      type: 'symbol',
      source: VALUES_ID,
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 13,
        'text-font': ['Noto Sans Bold'],
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(11, 18, 32, 0.85)', 'text-halo-width': 1.4 },
    });

    this.setIsobars(this.isobars);
    this.setFronts(this.fronts);
    this.setStorms(this.storms);
    this.drawValues();
    this.setAlerts(this.alerts);
    this.labelBasemap();
  }
}
