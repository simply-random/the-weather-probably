export const messages = {
  title: 'The Ground, Probably',
  subtitle: 'Quakes, Volcanoes & Floods',

  catAll: 'All',
  catQuakes: 'Quakes',
  catVolcanoes: 'Volcanoes',
  catFires: 'Fires',
  catFloods: 'Floods',
  railFeed: 'Feed',
  dockAriaLabel: 'Global hazard counts',
  liveEarthHazards: 'Live Earth Hazards',
  hazardCounts: '{quakes} quakes · {volcanoes} volcanoes · {fires} fires · {floods} floods',

  scaleMagTitle: 'Mag',
  scaleMagDesc: 'Earthquake magnitude (USGS)',

  earthquakeFallback: 'Earthquake',
  hazardEventFallback: 'Hazard event',
  tsunamiAlert: 'TSUNAMI ALERT',
  usgsLink: 'USGS →',

  localHazardCheck: 'Local Hazard Check (500 km)',
  nearbyQuakesSummary: '{count} M{mag}+ quakes ({window})',
  strongestNearbyQuake: 'Strongest Nearby Quake',
  none: 'None',
  quakeDistancePlace: '{dist} km · {place}',
  quietNearby: 'Quiet ({window})',
  riverFloodOutlook: 'River Flood Outlook',
  loading: 'Loading…',
  peak7dFlow: 'Peak 7d: {value} m³/s',
  glofasModel: 'GloFAS global model',
  riverDischarge7d: '7-Day River Discharge',
  normalFlow: 'Normal: {value}',

  floodNoGauge: 'No river gauge',
  floodHighRisk: 'High flood risk',
  floodElevated: 'Elevated flow',
  floodLowDry: 'Low flow / Dry',
  floodNormal: 'Normal flow',

  hazardLayers: 'Hazard Layers',
  layerAllHazards: 'All Live Hazards',
  layerEarthquakes: 'Earthquakes ({count})',
  layerVolcanoes: 'Volcanoes ({count})',
  layerWildfires: 'Wildfires ({count})',
  layerFloods: 'Floods ({count})',
  srcUsgsEonet: 'USGS + NASA EONET',
  srcUsgsFeed: 'USGS M{mag}+ ({window})',
  srcNasaEonet: 'NASA EONET',
  quakeWindowAndMag: 'Quake Time Window & Magnitude',
  window24h: '24h',
  window7d: '7d',
  window30d: '30d',

  strongestQuakesAria: 'Strongest Earthquakes',
  strongestQuakesTitle: 'Strongest Quakes ({window})',

  sourceUsgsName: 'USGS Earthquake Hazards',
  sourceUsgsAgency: 'U.S. Geological Survey (Public Domain)',
  sourceUsgsScope: 'Real-time global M2.5+ earthquakes (past 7 days)',
  sourceEonetAgency: 'NASA Earth Observatory',
  sourceEonetScope: 'Active global volcanoes, wildfires, and flood events',
  sourceGlofasName: 'Open-Meteo Flood (GloFAS)',
  sourceGlofasScope: 'Global river discharge & 7-day flood forecast',
} as const;

export type GroundMessageKey = keyof typeof messages;
export type GroundMessages = Record<GroundMessageKey, string>;
