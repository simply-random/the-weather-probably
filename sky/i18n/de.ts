import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'Polarlicht & Sternenhimmel',

  // Action rail
  railNight: 'Nacht',
  railClear: 'Klar',
  railAurora: 'Polarlicht',
  railSpace: 'Weltraum',

  // Hover readout
  hoverDark: '{pct}% dunkel',
  hoverAurora: '{pct}% Polarlicht',

  // Scale legend
  scaleSkyTitle: 'Himmel',
  scaleDarknessDesc: 'Dunkelheit',
  scaleAuroraDesc: 'Polarlichtwahrscheinlichkeit (%)',
  scaleDay: 'Tag',
  scaleDusk: 'Dämmerung',
  scaleDark: 'Dunkel',

  // Layers drawer
  layerAuroraClear: 'Klarhimmel-Polarlicht',
  layerAuroraClearSrc: 'OVATION × GFS-Wolken',
  layerAurora: 'OVATION-Polarlichtoval',
  layerAuroraSrc: 'NOAA SWPC · 30 Min.',
  layerNight: 'Astronomische Nacht',
  layerNightSrc: 'Live-Tag-Nacht-Grenze',

  // Place card
  magLat: 'Mag. {deg}°',
  tonightsSky: 'Himmel heute Nacht',
  auroraCloudAdj: 'Polarlicht (wolkenbereinigt)',
  overheadPct: 'Zenit: {pct}%',
  stargazingScore: 'Sternenbeobachtung',
  cloudsPct: 'Wolken: {pct}%',
  moon: 'Mond',
  nextMeteorShower: 'Nächster Meteorstrom',
  showerPeakInDays: '{peak} (in {days} T.)',
  hideHourlySky: 'Stündliche Ansicht ausblenden',
  showHourlySky: 'Stündliches Sichtfenster (18 Std.)',
  hourlyStargazingTitle: 'Stündliche Beobachtungsqualität',
  higherClearer: 'Höher = klarer',
  hourlyBarTooltip: '{hour}: {score}/100 ({clouds}% Wolken)',

  // Moon phases
  moonNew: 'Neumond',
  moonWaxingCrescent: 'Zunehmende Sichel',
  moonFirstQuarter: 'Erstes Viertel',
  moonWaxingGibbous: 'Zunehmender Mond',
  moonFull: 'Vollmond',
  moonWaningGibbous: 'Abnehmender Mond',
  moonLastQuarter: 'Letztes Viertel',
  moonWaningCrescent: 'Abnehmende Sichel',

  // Meteor showers
  showerQuadrantids: 'Quadrantiden',
  showerLyrids: 'Lyriden',
  showerEtaAquariids: 'Eta-Aquariiden',
  showerPerseids: 'Perseiden',
  showerOrionids: 'Orioniden',
  showerLeonids: 'Leoniden',
  showerGeminids: 'Geminiden',
  showerUrsids: 'Ursiden',

  // Bottom Kp dock
  kpTimelineAria: 'Kp-Index-Zeitachse',
  kpSliderAria: 'Kp-Zeitachse',
  liveOvation: 'Live OVATION',
  dockWind: 'Wind {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Weltraumwetter',
  solarWindSpeed: 'Sonnenwindgeschwindigkeit',
  densityValue: 'Dichte: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Südwärts (<0) fördert Polarlicht',
  currentPeakKp: 'Aktueller / 3-Tage-Spitzen-Kp',
  kpStormThreshold: '≥ 5 = G1-Sturm',
  noaaScales: 'NOAA-Skalen',
  noaaScalesDesc: 'Geomagnetisch · Funk · Solar',
  kpForecastTitle: '3-Tage-Prognose Planetarer Kp',
  kpChartAria: '3-Tage-Kp-Prognose',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Spitze {kp}',
  imfBzTrendTitle: 'IMF Bz (2-Stunden-Trend)',

  // Data sources
  sourceAgencyUsGov: 'Gemeinfrei (US-Regierung)',
  sourceScopeSwpc: 'OVATION-Prime-Polarlichtwahrscheinlichkeit, planetare Kp-Prognose, DSCOVR-Sonnenwind und R/S/G-Sturmskalen',
  sourceNameGfs: 'NOAA GFS 0,25° Wolken',
  sourceScopeGfs: 'Globale Live-Bewölkungsmaske für Polarlichtsichtbarkeit bei klarem Himmel',
  sourceScopeOpenMeteo: 'Stündliche Bewölkung und Sichtweite für heutige Sternenbeobachtungs- und Polarlichtwerte',
};
