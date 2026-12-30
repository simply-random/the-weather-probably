export interface ClimateSourceEntry {
  id: string;
  name: string;
  agency: string;
  scope: string;
  url: string;
}

export const CLIMATE_SOURCES: readonly ClimateSourceEntry[] = [
  {
    id: 'nex-cmip6',
    name: 'NEX-GDDP-CMIP6',
    agency: 'NASA Earth Exchange (Public Domain)',
    scope: 'Downscaled CMIP6 multi-model daily projections (SSP2-4.5 & SSP5-8.5, 1985–2100)',
    url: 'https://www.nccs.nasa.gov/services/data-collections/land-based-products/nex-gddp-cmip6',
  },
  {
    id: 'gistemp',
    name: 'GISTEMP v4 / NOAA GlobalTemp',
    agency: 'NASA GISS & NOAA NCEI',
    scope: 'Observed global annual surface temperature anomalies (1950–2025)',
    url: 'https://data.giss.nasa.gov/gistemp/',
  },
  {
    id: 'geonames',
    name: 'GeoNames & OpenFreeMap',
    agency: 'GeoNames (CC BY 4.0) / OSM (ODbL)',
    scope: 'City search, climate analog reference cities, and vector basemap',
    url: 'https://www.geonames.org/',
  },
];
