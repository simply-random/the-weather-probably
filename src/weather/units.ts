import { deviceLocales, fixed, isLanguageSetting, locale, t, type LanguageSetting, type MessageKey } from '../i18n';
import { categoryName, rampOf } from './ramps';
import { localTime } from './zone';

export type TempUnit = 'F' | 'C';
export type WindUnit = 'mph' | 'kmh' | 'ms' | 'kt' | 'bft';
export type PrecipUnit = 'in' | 'mm';
export type PressureUnit = 'hPa' | 'inHg';
export type Theme = 'light' | 'dark';
/** 'auto': the same as the device. */
export type ThemeSetting = 'auto' | Theme;

export interface UserSettings {
  language: LanguageSetting;
  temp: TempUnit;
  wind: WindUnit;
  precip: PrecipUnit;
  pressure: PressureUnit;
  hour24: boolean;
  theme: ThemeSetting;
  opacity: number;
  showParticles: boolean;
  showIsobars: boolean;
  showCityBadges: boolean;
  showValues: boolean;
  showFronts: boolean;
  showAlerts: boolean;
  /** Hurricane tracks. */
  showStorms: boolean;
  showCrosshair: boolean;
  pitch3d: boolean;
  /** Sections of the settings that are unfolded. */
  openNotify: boolean;
  openUnits: boolean;
  openLayers: boolean;
}

const SETTINGS_KEY = 'twp.settings.v1';
/** Raise when a default changes: all settings are saved on the first visit, so saved ones would hide the new default. */
const DEFAULTS_REVISION = 3;

export const DEFAULT_SETTINGS: UserSettings = {
  language: 'auto',
  temp: 'F',
  wind: 'mph',
  precip: 'in',
  pressure: 'hPa',
  hour24: false,
  theme: 'auto',
  opacity: 0.78,
  showParticles: true,
  showIsobars: false,
  showCityBadges: false,
  showValues: false,
  showFronts: false,
  showAlerts: false,
  showStorms: true,
  showCrosshair: false,
  pitch3d: false,
  openNotify: true,
  openUnits: true,
  openLayers: true,
};

/** Units and clock people expect where the device is from; US ones when it doesn't say. */
export function regionalDefaults(deviceLocale: string | undefined): UserSettings {
  if (!deviceLocale) return DEFAULT_SETTINGS;
  const { language, region = language === 'en' ? 'US' : '' } = new Intl.Locale(deviceLocale);
  const clock = new Intl.DateTimeFormat(deviceLocale, { hour: 'numeric' }).resolvedOptions();
  const local = { ...DEFAULT_SETTINGS, hour24: !clock.hour12 };
  if (region === 'US') return local;
  return { ...local, temp: 'C', wind: region === 'GB' ? 'mph' : 'kmh', precip: 'mm' };
}

export function loadSettings(): UserSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return regionalDefaults(deviceLocales()[0]);
    // `mapTheme`: from before the theme covered the whole app
    const { revision = 1, mapTheme, ...parsed } = JSON.parse(raw) as Partial<UserSettings> & {
      revision?: number;
      mapTheme?: string;
    };
    const theme = parsed.theme ?? mapTheme;
    if (revision < 2) {
      delete parsed.showIsobars;
      delete parsed.showFronts;
    }
    if (revision < 3) {
      delete parsed.showCityBadges;
      delete parsed.showFronts;
    }
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      language: isLanguageSetting(parsed.language) ? parsed.language : 'auto',
      theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
      opacity:
        typeof parsed.opacity === 'number' && Number.isFinite(parsed.opacity)
          ? Math.max(0.35, Math.min(0.95, parsed.opacity))
          : DEFAULT_SETTINGS.opacity,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, revision: DEFAULTS_REVISION }));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

export const MAP_STYLES: Record<Theme, { url: string }> = {
  light: { url: 'https://tiles.openfreemap.org/styles/positron' },
  dark: { url: 'https://tiles.openfreemap.org/styles/dark' },
};

const BFT_THRESHOLDS_MS = [0.5, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];

export function msToBeaufort(ms: number): number {
  for (let i = 0; i < BFT_THRESHOLDS_MS.length; i += 1) {
    if (ms < BFT_THRESHOLDS_MS[i]) return i;
  }
  return 12;
}

export function convertTemp(c: number, unit: TempUnit): number {
  return unit === 'F' ? (c * 9) / 5 + 32 : c;
}

export function convertWind(ms: number, unit: WindUnit): number {
  switch (unit) {
    case 'mph':
      return ms * 2.236936;
    case 'kmh':
      return ms * 3.6;
    case 'kt':
      return ms * 1.943844;
    case 'bft':
      return msToBeaufort(ms);
    default:
      return ms;
  }
}

export function windUnitLabel(unit: WindUnit): string {
  return unit === 'kmh' ? 'km/h' : unit === 'ms' ? 'm/s' : unit === 'bft' ? 'Bft' : unit;
}

/** There is no setting for distances: miles go with miles an hour (as in Britain) and with inches. */
export function usesMiles(settings: UserSettings): boolean {
  return settings.wind === 'mph' || settings.precip === 'in';
}

export const KM_PER_MILE = 1.609344;
export const M_PER_FOOT = 0.3048;

/** A difference with its sign. */
export function signed(v: number): string {
  const n = Math.round(v);
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}

/** A difference between two temperatures (°C) in degrees of the unit. */
export function tempDifference(c: number, unit: TempUnit): number {
  return unit === 'F' ? c * 1.8 : c;
}

export function formatBySettings(layer: string, settings: UserSettings, v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (layer === 'wx') return categoryName(v);
  const kind = rampOf(layer).kind;
  switch (kind) {
    case 'temp': {
      const val = convertTemp(v, settings.temp);
      return `${Math.round(val)}°${settings.temp}`;
    }
    case 'speed': {
      const val = convertWind(v, settings.wind);
      const digits = settings.wind === 'ms' ? 1 : 0;
      return `${fixed(val, digits)} ${windUnitLabel(settings.wind)}`;
    }
    case 'rate': {
      if (settings.precip === 'in') return `${fixed(v / 25.4, 2)} in/h`;
      return `${fixed(v, 1)} mm/h`;
    }
    case 'rain':
      return settings.precip === 'in' ? `${fixed(v / 25.4, 2)} in` : `${fixed(v, 1)} mm`;
    case 'snow':
      return settings.precip === 'in' ? `${fixed(v / 2.54, 1)} in` : `${fixed(v, v < 10 ? 1 : 0)} cm`;
    case 'pressure': {
      if (settings.pressure === 'inHg') return `${fixed(v * 0.02953, 2)} inHg`;
      return `${Math.round(v)} hPa`;
    }
    case 'dbz':
      return `${Math.round(v)} dBZ`;
    case 'percent':
      return `${Math.round(v)}%`;
    case 'flux':
      return `${Math.round(v)} W/m²`;
    case 'distance': {
      const miles = usesMiles(settings);
      const val = miles ? v / KM_PER_MILE : v;
      return `${fixed(val, val < 1 ? 2 : val < 5 ? 1 : 0)} ${miles ? 'mi' : 'km'}`;
    }
    case 'energy':
      return `${Math.round(v)} J/kg`;
    case 'height': {
      const feet = settings.precip === 'in';
      const val = feet ? v / M_PER_FOOT : v;
      return `${fixed(val, feet && val >= 3 ? 0 : 1)} ${feet ? 'ft' : 'm'}`;
    }
    case 'period':
      return `${Math.round(v)} s`;
    case 'mass':
      return `${Math.round(v)} µg/m³`;
    case 'flashes':
      return v < 0.05 ? '0' : `${fixed(v, 1)} /km²`;
    case 'hail':
      if (v < 0.05) return '0';
      return settings.precip === 'in' ? `${fixed(v / 2.54, 2)} in` : `${fixed(v, 1)} cm`;
    case 'index':
      return String(Math.round(v));
    case 'difference':
      return `${signed(tempDifference(v, settings.temp))}°${settings.temp}`;
    default:
      return fixed(v, 1);
  }
}

export function formatPrecipTotal(mm: number, unit: PrecipUnit): string {
  if (!Number.isFinite(mm) || mm <= 0.01) return '0';
  if (unit === 'in') return `${fixed(mm / 25.4, 2)} in`;
  return `${fixed(mm, 1)} mm`;
}

/** Kind of rain or snow a weather code stands for, whatever its strength. */
export function precipKey(wx: number) {
  if (wx >= 70) return 'thunderstorms';
  if (wx >= 61) return 'freezingRain';
  if (wx >= 51) return 'sleet';
  if (wx >= 41) return 'snow';
  return wx >= 31 ? 'rain' : null;
}

export function precipType(wx: number): string | null {
  const key = precipKey(wx);
  return key && t(key);
}

export function formatCompactBadge(layer: string, settings: UserSettings, v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (layer === 'wx') return precipType(v) ?? categoryName(v);
  const kind = rampOf(layer).kind;
  if (kind === 'temp') return `${Math.round(convertTemp(v, settings.temp))}°`;
  if (kind === 'speed') return `${Math.round(convertWind(v, settings.wind))}`;
  if (kind === 'difference') return `${signed(tempDifference(v, settings.temp))}°`;
  if (kind === 'mass') return `${Math.round(v)}`;
  return formatBySettings(layer, settings, v);
}

/** Number for the grid of values: no units, and nothing where there is nothing to report, so rain stands out. */
export function formatGridValue(layer: string, settings: UserSettings, v: number): string {
  if (!Number.isFinite(v)) return '';
  if (layer === 'wx') return precipType(v) ?? '';
  const { kind } = rampOf(layer);
  if (kind === 'rate') return v >= (settings.precip === 'in' ? 0.254 : 0.1) ? formatBySettings(layer, settings, v).split(' ')[0] : '';
  if (kind === 'rain' || kind === 'snow') return v >= 0.25 ? formatBySettings(layer, settings, v).split(' ')[0] : '';
  if (kind === 'dbz' || kind === 'flux') return v >= 5 ? String(Math.round(v)) : '';
  if (layer === 'pop') return v >= 10 ? formatBySettings(layer, settings, v) : '';
  if (kind === 'index') return v >= 0.5 ? String(Math.round(v)) : '';
  if (kind === 'distance') return v <= 16 ? formatBySettings(layer, settings, v).split(' ')[0] : '';
  if (kind === 'energy') return v >= 100 ? String(Math.round(v)) : '';
  if (kind === 'flashes' || kind === 'hail') return v >= (kind === 'hail' ? 0.3 : 0.1) ? formatBySettings(layer, settings, v).split(' ')[0] : '';
  if (kind === 'mass') return v >= 5 ? String(Math.round(v)) : '';
  if (kind === 'pressure' || kind === 'height' || kind === 'period') return formatBySettings(layer, settings, v).split(' ')[0];
  return formatCompactBadge(layer, settings, v);
}

/** Relative humidity (%) from temperature and dew point (°C) via Magnus formula. */
export function calcHumidity(tempC: number, dewC: number): number {
  if (!Number.isFinite(tempC) || !Number.isFinite(dewC)) return NaN;
  const rh = (100 * Math.exp((17.625 * dewC) / (243.04 + dewC))) / Math.exp((17.625 * tempC) / (243.04 + tempC));
  return Math.max(0, Math.min(100, rh));
}

export type WxIcon =
  | 'clear'
  | 'clear-night'
  | 'partly'
  | 'partly-night'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'sleet'
  | 'snow'
  | 'thunder';

/** Symbol for a forecast weather code, falling back to rain rate and cloud cover. */
export function wxIcon(wxCode: number, cloudPct: number, precipMm: number, isNight = false): WxIcon {
  const k = Math.round(wxCode);
  if (k >= 70) return 'thunder';
  if (k >= 51 && k <= 63) return 'sleet';
  if (k >= 41 && k <= 43) return 'snow';
  if (k >= 31 && k <= 33) return 'rain';
  if (k >= 11 && k <= 22) return 'fog';
  if (precipMm >= 0.4) return 'rain';
  if (cloudPct >= 80) return 'cloudy';
  if (cloudPct >= 35) return isNight ? 'partly-night' : 'partly';
  return isNight ? 'clear-night' : 'clear';
}

const WX_ICON_TEXT: Record<WxIcon, MessageKey> = {
  clear: 'clear',
  'clear-night': 'clear',
  partly: 'partlyCloudy',
  'partly-night': 'partlyCloudy',
  cloudy: 'cloudy',
  fog: 'fog',
  rain: 'rain',
  sleet: 'sleetOrFreezingRain',
  snow: 'snow',
  thunder: 'thunderstorms',
};

/** What a weather symbol means, for screen readers. */
export function wxIconText(icon: WxIcon): string {
  return t(WX_ICON_TEXT[icon]);
}

/** Whether the sun is down at a place and moment (accurate to a few minutes). */
export function isNightAt(lat: number, lon: number, ms: number): boolean {
  const rad = Math.PI / 180;
  const days = ms / 86400e3 - 10957.5; // since 2000-01-01 12:00 UTC
  const g = (357.529 + 0.98560028 * days) * rad;
  const eclLon = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const tilt = 23.439 * rad;
  const ra = Math.atan2(Math.cos(tilt) * Math.sin(eclLon), Math.cos(eclLon));
  const decl = Math.asin(Math.sin(tilt) * Math.sin(eclLon));
  const hourAngle = (280.46062 + 360.98564737 * days + lon) * rad - ra;
  const sinElev = Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(hourAngle);
  return sinElev < Math.sin(-0.833 * rad);
}

/** Approximate sunrise/sunset UTC epoch ms for (lat, lon, date) using NOAA solar equations (0 API calls). */
export function calcSunTimes(lat: number, lon: number, dateMs: number): { sunrise: number; sunset: number } | null {
  const d = new Date(dateMs);
  const startOfYear = Date.UTC(d.getUTCFullYear(), 0, 1);
  const doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - startOfYear) / 86400e3) + 1;
  const rad = Math.PI / 180;
  const gamma = (2 * Math.PI * (doy - 1)) / 365;
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma);
  const cosHa =
    Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1) return null;
  const haDeg = Math.acos(cosHa) / rad;
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const sunriseMin = 720 - 4 * (lon + haDeg) - eqtime;
  const sunsetMin = 720 - 4 * (lon - haDeg) - eqtime;
  return {
    sunrise: dayStart + sunriseMin * 60e3,
    sunset: dayStart + sunsetMin * 60e3,
  };
}

/** `zone` is the time zone to show it in; the device's own without one. */
export function formatClock(ms: number, hour24: boolean, zone?: string): string {
  return new Date(ms).toLocaleTimeString(locale(), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: !hour24,
    timeZone: zone,
  });
}

export function formatHourTick(ms: number, hour24: boolean, zone?: string): string {
  const { hour, minute } = localTime(ms, zone);
  // Some zones are half an hour off the others, so a forecast step isn't on their full hour
  if (minute) return formatClock(ms, hour24, zone);
  if (hour24) return `${String(hour).padStart(2, '0')}:00`;
  return new Date(ms).toLocaleTimeString(locale(), { hour: 'numeric', hour12: true, timeZone: zone });
}

export function formatWeekday(ms: number, zone?: string): string {
  return new Date(ms).toLocaleDateString(locale(), { weekday: 'short', timeZone: zone });
}
