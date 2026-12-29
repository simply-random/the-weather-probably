import { useEffect, useMemo, useState } from 'react';
import type { Map as MaplibreMap } from 'maplibre-gl';
import { t } from '../i18n';
import { sampleValue } from '../weather/fieldData';
import { WEATHER_KINDS, inkOn, layerScale, liveRadarScales, weatherColour, type ScaleCell } from '../weather/legend';
import { ALERT_COLOURS, type AlertKind } from '../weather/overlays';
import type { DecodedField } from '../weather/types';
import type { UserSettings } from '../weather/units';

function Cells({ cells }: { cells: ScaleCell[] }) {
  return (
    <div className="scale-cells">
      {cells.map((c, i) => (
        <span key={i} className={c.text ? 'scale-named' : ''} style={{ background: c.colour, color: c.ink }}>
          {c.text}
        </span>
      ))}
    </div>
  );
}

/** The layer's colours as blocks, each with its value in the user's units. */
export function Legend({ layer, settings }: { layer: string; settings: UserSettings }) {
  const scale = layerScale(layer, settings);
  if (!scale) return null;
  return (
    <div className="scale">
      <span className="scale-title">{scale.unit}</span>
      <Cells cells={scale.cells} />
    </div>
  );
}

/** Live radar colours: rain and snow each have their own. */
export function LiveRadarKey() {
  return (
    <div className="scale-pair">
      {liveRadarScales(t('light'), t('heavy')).map((scale) => (
        <div key={scale.label} className="scale">
          <span className="scale-title">{t(scale.label)}</span>
          <Cells cells={scale.cells} />
        </div>
      ))}
    </div>
  );
}

/** What the alert area colours mean, for the kinds now in force. */
export function AlertsKey({ kinds, status }: { kinds: AlertKind[]; status: string }) {
  return (
    <div className="weather-key">
      <span className="key-status">{status}</span>
      {kinds.map((kind) => (
        <span key={kind} className="key-block" style={{ background: ALERT_COLOURS[kind], color: inkOn(ALERT_COLOURS[kind]) }}>
          {t(`alertKind.${kind}`)}
        </span>
      ))}
    </div>
  );
}

const MAX_SAMPLES = 10000;
const MIN_SPACING_PX = 5;

/** Weather codes drawn in the current view, looked up on a fine raster of screen points. */
function codesInView(map: MaplibreMap, field: DecodedField): Set<number> {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const step = Math.max(MIN_SPACING_PX, Math.sqrt((w * h) / MAX_SAMPLES));
  const codes = new Set<number>();
  for (let y = step / 2; y < h; y += step) {
    for (let x = step / 2; x < w; x += step) {
      const { lng, lat } = map.unproject([x, y]).wrap();
      codes.add(Math.round(sampleValue(field, lng, lat)));
    }
  }
  return codes;
}

/** Colour key for the Weather layer, with only the kinds of weather now on the map. */
export function WeatherKey({ map, field }: { map: MaplibreMap | null; field: DecodedField | null }) {
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    if (!map) return;
    const onMoved = () => setMoves((n) => n + 1);
    map.on('moveend', onMoved);
    return () => {
      map.off('moveend', onMoved);
    };
  }, [map]);

  const kinds = useMemo(() => {
    if (!map || !field) return null;
    const codes = codesInView(map, field);
    return WEATHER_KINDS.filter((kind) => kind.codes.some((c) => codes.has(c)));
  }, [map, field, moves]);

  return (
    <div className="weather-key">
      {kinds?.map((kind) => (
        <span key={kind.label} className="key-blocks">
          {/* Light to heavy, with the name on the first block */}
          {kind.codes.map((c, i) => (
            <span key={c} className="key-block" style={{ background: weatherColour(c), color: inkOn(weatherColour(c)) }}>
              {i === 0 && t(kind.label)}
            </span>
          ))}
        </span>
      ))}
      {kinds?.length === 0 && t('weatherKeyEmpty')}
    </div>
  );
}
