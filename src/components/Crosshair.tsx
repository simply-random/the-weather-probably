import { useEffect, useState } from 'react';
import type { Map as MaplibreMap } from 'maplibre-gl';
import { Icon } from './Icon';

interface CrosshairProps {
  map: MaplibreMap | null;
  format: (lon: number, lat: number) => string;
}

/** Centre readout. Owns the map-centre state so panning re-renders only this component, not the whole app. */
export function Crosshair({ map, format }: CrosshairProps) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!map) return;
    const onMove = () => setTick((t) => t + 1);
    map.on('move', onMove);
    return () => {
      map.off('move', onMove);
    };
  }, [map]);

  const center = map?.getCenter().wrap();
  return (
    <div className="crosshair-wrap" aria-hidden="true">
      <div className="crosshair-pill">{center ? format(center.lng, center.lat) : '—'}</div>
      <Icon name="crosshair" size={26} className="crosshair-plus" />
    </div>
  );
}
