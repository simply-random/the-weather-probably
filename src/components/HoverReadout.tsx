import { useEffect, useState } from 'react';
import type { Map as MaplibreMap, MapMouseEvent } from 'maplibre-gl';

interface HoverReadoutProps {
  map: MaplibreMap | null;
  /** Text for a point, or '' where there is no value. */
  format: (lon: number, lat: number) => string;
}

/** Value under the mouse pointer. Keeps the pointer position itself, so moving re-renders only this component. */
export function HoverReadout({ map, format }: HoverReadoutProps) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!map) return;
    const onMove = (e: MapMouseEvent) => {
      const overMarker = e.originalEvent.target instanceof Element && e.originalEvent.target.closest('.city-badge');
      setAt(e.originalEvent.buttons || overMarker ? null : { x: e.point.x, y: e.point.y });
    };
    const hide = () => setAt(null);
    map.on('mousemove', onMove);
    map.on('mouseout', hide);
    map.on('movestart', hide);
    return () => {
      map.off('mousemove', onMove);
      map.off('mouseout', hide);
      map.off('movestart', hide);
    };
  }, [map]);

  if (!map || !at) return null;
  const { lng, lat } = map.unproject([at.x, at.y]).wrap();
  const text = format(lng, lat);
  if (!text) return null;
  return (
    <div className="hover-readout" style={{ transform: `translate(${at.x + 14}px, ${at.y - 32}px)` }} aria-hidden="true">
      {text}
    </div>
  );
}
