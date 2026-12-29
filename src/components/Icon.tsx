import type { CSSProperties, ReactNode } from 'react';
import type { WxIcon } from '../weather/units';

/*
 * One icon set for the whole app: 24px grid, round line caps, one stroke weight, drawn in the text colour.
 * Weather symbols add a fixed accent (sun, moon, rain, snow, lightning) so they read at small sizes.
 *
 * Most shapes are from Lucide, https://lucide.dev, ISC License, Copyright (c) 2026 Lucide Icons and Contributors.
 * Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby
 * granted, provided that the above copyright notice and this permission notice appear in all copies.
 * Shapes Lucide took from Feather: MIT License, Copyright (c) 2013-present Cole Bemis.
 */

const SUN = 'var(--icon-sun)';
const MOON = 'var(--icon-moon)';
const RAIN = 'var(--icon-rain)';
const SNOW = 'var(--icon-snow)';
const BOLT = 'var(--icon-bolt)';

const CLOUD = <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />;
const FULL_CLOUD = <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9" />;
const SUN_SHAPE = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </>
);

const WEATHER: Record<WxIcon, ReactNode> = {
  clear: <g stroke={SUN}>{SUN_SHAPE}</g>,
  'clear-night': (
    <path
      stroke={MOON}
      d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"
    />
  ),
  partly: (
    <>
      <path
        stroke={SUN}
        d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2m-2.93-7.07-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128"
      />
      <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6" />
    </>
  ),
  'partly-night': (
    <>
      <path
        stroke={MOON}
        d="M18.376 14.512a6 6 0 0 0 3.461-4.127c.148-.625-.659-.97-1.248-.714a4 4 0 0 1-5.259-5.26c.255-.589-.09-1.395-.716-1.248a6 6 0 0 0-4.594 5.36"
      />
      <path d="M13 16a3 3 0 0 1 0 6H7a5 5 0 1 1 4.9-6z" />
    </>
  ),
  cloudy: FULL_CLOUD,
  fog: (
    <>
      {CLOUD}
      <path d="M16 17H7M17 21H9" />
    </>
  ),
  rain: (
    <>
      {CLOUD}
      <path stroke={RAIN} d="M16 14v6M8 14v6M12 16v6" />
    </>
  ),
  sleet: (
    <>
      {CLOUD}
      <path stroke={RAIN} d="M16 14v2M8 14v2M12 16v2" />
      <path stroke={SNOW} strokeWidth="2.6" d="M16 20h.01M8 20h.01M12 22h.01" />
    </>
  ),
  snow: (
    <>
      {CLOUD}
      <path stroke={SNOW} strokeWidth="2.6" d="M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01" />
    </>
  ),
  thunder: (
    <>
      <path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973" />
      <path stroke={BOLT} d="m13 12-3 5h4l-3 5" />
    </>
  ),
};

const UI = {
  temperature: <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0" />,
  feels: (
    <>
      <path d="M12 8v6m4 7-.59-1.27A32.6 32.6 0 0 0 12 14a32.6 32.6 0 0 0-3.41 5.73L8 21M5 6s3.5 2 7 2 7-2 7-2" />
      <circle cx="12" cy="4" r="1" fill="currentColor" />
    </>
  ),
  precipitation: (
    <>
      {CLOUD}
      <path d="M16 14v6M8 14v6M12 16v6" />
    </>
  ),
  radar: (
    <>
      <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34M4 6h.01M2.29 9.62a10 10 0 1 0 19.02-1.27M16.24 7.76a6 6 0 1 0-8.01 8.91M12 18h.01M17.99 11.66a6 6 0 0 1-2.22 5.01M13.41 10.59l5.66-5.66" />
      <circle cx="12" cy="12" r="2" />
    </>
  ),
  'live-radar': (
    <>
      <path d="M18 12a6 6 0 0 0-6-6M22 12A10 10 0 0 0 12 2M9 15l4-4" />
      <path d="M2.824 10.459a8 8 0 0 0 10.717 10.717c.558-.276.623-1.012.183-1.452l-9.448-9.448c-.44-.44-1.176-.375-1.452.183" />
    </>
  ),
  weather: (
    <>
      <path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2m-2.93-7.07-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128" />
      <path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6" />
    </>
  ),
  wind: <path d="M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2" />,
  gust: <path d="M17.5 5a2.5 2.5 0 1 1 2 4H10M6 9H2M13.8 18.6A2 2 0 1 0 15 15H8M4 15H2" />,
  cloud: FULL_CLOUD,
  'dew-point': (
    <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7" />
  ),
  'rain-total': (
    <>
      <path d="M5.116 4.104A1 1 0 0 1 6.11 3h11.78a1 1 0 0 1 .994 1.105L17.19 20.21A2 2 0 0 1 15.2 22H8.8a2 2 0 0 1-2-1.79z" />
      <path d="M6 12a5 5 0 0 1 6 0 5 5 0 0 0 6 0" />
    </>
  ),
  snowflake: (
    <path d="m10 20-1.25-2.5L6 18M10 4 8.75 6.5 6 6m8 14 1.25-2.5L18 18M14 4l1.25 2.5L18 6m-1 15-3-6h-4m7-12-3 6 1.5 3M2 12h6.5L10 9m10 1-1.5 2 1.5 2m2-2h-6.5L14 15M4 10l1.5 2L4 14m3 7 3-6-1.5-3M7 3l3 6h4" />
  ),
  'snow-depth': (
    <>
      <path d="m8 3 4 8 5-5 5 15H2L8 3z" />
      <path d="M4.14 15.08c2.62-1.57 5.24-1.43 7.86.42 2.74 1.94 5.49 2 8.23.19" />
    </>
  ),
  humidity: (
    <>
      <path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z" />
      <path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97" />
    </>
  ),
  pressure: <path d="m12 14 4-4M3.34 19a10 10 0 1 1 17.32 0" />,
  sun: SUN_SHAPE,
  night: (
    <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401M19 3v4M21 5h-4" />
  ),
  wave: <path d="M2 16c4 0 4.5-3.5 6.5-7S14.5 4 18 7.5c-3-.4-5 1.2-5 4s2.5 4.5 9 4.5M2 20.5h20" />,
  swell: <path d="M2 9c3.3 0 3.3-3 6.6-3s3.4 3 6.7 3S18.6 6 22 6M2 17c3.3 0 3.3-3 6.6-3s3.4 3 6.7 3 3.3-3 6.7-3" />,
  period: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  particles: (
    <>
      <circle cx="7" cy="8" r="3" />
      <circle cx="16.5" cy="15.5" r="3.5" />
      <path strokeWidth="2.6" d="M16 5h.01M6 17h.01M10.5 20h.01M20.5 8.5h.01M11.5 12.5h.01" />
    </>
  ),
  visibility: (
    <>
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  storm: (
    <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" />
  ),
  lightning: (
    <>
      <path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973" />
      <path d="m13 12-3 5h4l-3 5" />
    </>
  ),
  hail: (
    <>
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <circle cx="8" cy="17" r="1.6" />
      <circle cx="15" cy="16" r="1.6" />
      <circle cx="12" cy="21" r="1.6" />
    </>
  ),
  smoke: <path d="M7 21c-3-3 3-5 0-9s3-5 0-9M13 21c-3-3 3-5 0-9s3-5 0-9M19 21c-3-3 3-5 0-9s3-5 0-9" />,
  streamlines: (
    <path d="M2 12q2.5 2 5 0t5 0 5 0 5 0M2 19q2.5 2 5 0t5 0 5 0 5 0M2 5q2.5 2 5 0t5 0 5 0 5 0" />
  ),
  umbrella: <path d="M22 12a10.06 10.06 0 0 0-20 0zM12 12v8a2 2 0 0 0 4 0M12 2v1" />,
  glasses: (
    <>
      <circle cx="6" cy="15" r="4" />
      <circle cx="18" cy="15" r="4" />
      <path d="M14 15a2 2 0 0 0-4 0M2.5 13 5 7c.7-1.3 1.4-2 3-2M21.5 13 19 7c-.7-1.3-1.5-2-3-2" />
    </>
  ),
  unusual: (
    <path d="M12 9a4 4 0 0 0-2 7.5M12 3v2M6.6 18.4l-1.4 1.4M20 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0M4 13H2M6.34 7.34 4.93 5.93" />
  ),
  tide: (
    <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
  ),
  satellite: <path d="M13 7 9 3 5 7l4 4M17 11l4 4-4 4-4-4M8 12l4 4 6-6-4-4zM16 8l3-3M9 21a6 6 0 0 0-6-6" />,
  settings: (
    <path d="M10 5H3M12 19H3M14 3v4M16 17v4M21 12h-9M21 19h-5M21 5h-7M8 10v4M8 12H3" />
  ),
  star: (
    <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z" />
  ),
  locate: (
    <>
      <path d="M2 12h3M19 12h3M12 2v3M12 19v3" />
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  search: (
    <>
      <path d="m21 21-4.34-4.34" />
      <circle cx="11" cy="11" r="8" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  plus: <path d="M5 12h14M12 5v14" />,
  grip: <path d="M5 9h14M5 15h14" />,
  minus: <path d="M5 12h14" />,
  expand: <path d="M15 3h6v6M21 3l-7 7M3 21l7-7M9 21H3v-6" />,
  play: (
    <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
  ),
  pause: (
    <>
      <rect x="5" y="4" width="4.5" height="16" rx="1" />
      <rect x="14.5" y="4" width="4.5" height="16" rx="1" />
    </>
  ),
  alert: (
    <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" />
  ),
  'wind-arrow': (
    <path d="M5.43 20.9a1 1 0 0 1-1.36-1.28l7-17a1 1 0 0 1 1.85 0l7 17a1 1 0 0 1-1.35 1.28l-5.28-2.5a3 3 0 0 0-2.58 0z" />
  ),
  crosshair: <path d="M12 4v16M4 12h16" />,
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
    </>
  ),
};

export type IconName = keyof typeof UI;

interface SvgProps {
  size: number;
  filled?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

function Svg({ size, filled, label, className = '', style, children }: SvgProps) {
  return (
    <svg
      className={`icon ${className}`}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {children}
    </svg>
  );
}

/** A control or layer symbol. Decorative: the button or text next to it carries the name. */
export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & Omit<SvgProps, 'size' | 'children' | 'label'>) {
  return (
    <Svg size={size} {...rest}>
      {UI[name]}
    </Svg>
  );
}

/** Sky condition symbol. Pass `label` where no text beside it says the same. */
export function WeatherIcon({ name, size = 18, label }: { name: WxIcon; size?: number; label?: string }) {
  return (
    <Svg size={size} label={label} className="wx-icon">
      {WEATHER[name]}
    </Svg>
  );
}
