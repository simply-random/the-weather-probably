export type ClimateScenario = 'ssp245' | 'ssp585';

export type ClimateDecade = 2030 | 2050 | 2070 | 2090;

export type ClimateMapLayer =
  | 'temp_anom'
  | 'summer_anom'
  | 'winter_anom'
  | 'precip_pct'
  | 'hot_days'
  | 'frost_days'
  | 'dry_days';

export const SCENARIOS: readonly ClimateScenario[] = ['ssp245', 'ssp585'];
export const DECADES: readonly ClimateDecade[] = [2030, 2050, 2070, 2090];

export const WEATHER_APP_URL = 'https://the-weather-probably.pages.dev';
export const SEASON_APP_URL = 'https://the-season-probably.pages.dev';
