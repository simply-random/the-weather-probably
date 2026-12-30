export const messages = {
  title: 'The Sky, Probably',
  subtitle: 'Aurora & Stargazing',

  // Action rail
  railNight: 'Night',
  railClear: 'Clear',
  railAurora: 'Aurora',
  railSpace: 'Space',

  // Hover readout
  hoverDark: '{pct}% dark',
  hoverAurora: '{pct}% aurora',

  // Scale legend
  scaleSkyTitle: 'Sky',
  scaleDarknessDesc: 'Darkness',
  scaleAuroraDesc: 'Aurora probability (%)',
  scaleDay: 'Day',
  scaleDusk: 'Dusk',
  scaleDark: 'Dark',

  // Layers drawer
  layerAuroraClear: 'Clear-Sky Aurora',
  layerAuroraClearSrc: 'OVATION × GFS Clouds',
  layerAurora: 'OVATION Aurora Oval',
  layerAuroraSrc: 'NOAA SWPC · 30m',
  layerNight: 'Astronomical Night',
  layerNightSrc: 'Live solar terminator',

  // Place card
  magLat: 'Mag {deg}°',
  tonightsSky: "Tonight's Sky",
  auroraCloudAdj: 'Aurora (cloud-adj)',
  overheadPct: 'Overhead: {pct}%',
  stargazingScore: 'Stargazing score',
  cloudsPct: 'Clouds: {pct}%',
  moon: 'Moon',
  nextMeteorShower: 'Next meteor shower',
  showerPeakInDays: '{peak} (in {days}d)',
  hideHourlySky: 'Hide hourly sky',
  showHourlySky: 'Hourly viewing window (18h)',
  hourlyStargazingTitle: 'Hourly Stargazing Quality',
  higherClearer: 'Higher = clearer',
  hourlyBarTooltip: '{hour}: {score}/100 ({clouds}% clouds)',

  // Moon phases
  moonNew: 'New Moon',
  moonWaxingCrescent: 'Waxing Crescent',
  moonFirstQuarter: 'First Quarter',
  moonWaxingGibbous: 'Waxing Gibbous',
  moonFull: 'Full Moon',
  moonWaningGibbous: 'Waning Gibbous',
  moonLastQuarter: 'Last Quarter',
  moonWaningCrescent: 'Waning Crescent',

  // Meteor showers
  showerQuadrantids: 'Quadrantids',
  showerLyrids: 'Lyrids',
  showerEtaAquariids: 'Eta Aquariids',
  showerPerseids: 'Perseids',
  showerOrionids: 'Orionids',
  showerLeonids: 'Leonids',
  showerGeminids: 'Geminids',
  showerUrsids: 'Ursids',

  // Bottom Kp dock
  kpTimelineAria: 'Kp index timeline',
  kpSliderAria: 'Kp timeline',
  liveOvation: 'Live OVATION',
  dockWind: 'Wind {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Space Weather',
  solarWindSpeed: 'Solar Wind Speed',
  densityValue: 'Density: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Southward (<0) drives aurora',
  currentPeakKp: 'Current / 3d Peak Kp',
  kpStormThreshold: '≥ 5 = G1 Storm',
  noaaScales: 'NOAA Scales',
  noaaScalesDesc: 'Geomagnetic · Radio · Solar',
  kpForecastTitle: '3-Day Planetary Kp Forecast',
  kpChartAria: '3-day Kp forecast',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Peak {kp}',
  imfBzTrendTitle: 'IMF Bz (2-Hour Trend)',

  // Data sources
  sourceAgencyUsGov: 'U.S. Government Public Domain',
  sourceScopeSwpc: 'OVATION Prime aurora probability, planetary Kp forecast, DSCOVR solar wind, and R/S/G storm scales',
  sourceNameGfs: 'NOAA GFS 0.25° Clouds',
  sourceScopeGfs: 'Live global cloud cover mask for clear-sky aurora viewability',
  sourceScopeOpenMeteo: 'Hourly cloud cover and visibility for tonight stargazing & aurora scores',
} as const;

export type SkyMessageKey = keyof typeof messages;
export type SkyMessages = Record<SkyMessageKey, string>;
