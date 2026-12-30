export interface DataSourceEntry {
  id: string;
  name: string;
  agency: string;
  scope: string;
  url: string;
}

export const DATA_SOURCES: readonly DataSourceEntry[] = [
  {
    id: 'gefs',
    name: 'GEFS 35-day',
    agency: 'NOAA NCEP',
    scope: 'Weeks 2–5 ensemble & Polar Vortex',
    url: 'https://www.emc.ncep.noaa.gov/emc/pages/numerical_forecast_systems/gefs.php',
  },
  {
    id: 'c3s',
    name: 'C3S Multi-System',
    agency: 'Copernicus (CC BY 4.0)',
    scope: 'Months 1–6 multi-model seasonal outlook',
    url: 'https://climate.copernicus.eu/seasonal-forecasts',
  },
  {
    id: 'cfs',
    name: 'CFSv2',
    agency: 'NOAA NCEP',
    scope: 'Months 1–9 seasonal outlook & ENSO plume',
    url: 'https://www.cpc.ncep.noaa.gov/products/CFSv2/CFSv2_body.html',
  },
  {
    id: 'era5',
    name: 'ERA5 Monthly Reanalysis',
    agency: 'Copernicus / ECMWF (CC BY 4.0)',
    scope: 'Past 30 years history & 1991–2020 normals',
    url: 'https://cds.climate.copernicus.eu/',
  },
  {
    id: 'cpc',
    name: 'CPC Indices & Outlooks',
    agency: 'NOAA CPC',
    scope: 'ENSO, ONI, AO/NAO, PNA, SAM, QBO, MJO, Past 30d, Soil moisture, US outlooks',
    url: 'https://www.cpc.ncep.noaa.gov/',
  },
  {
    id: 'oisst',
    name: 'OISST v2.1',
    agency: 'NOAA NCEI',
    scope: 'Ocean warmth (SST anomaly) & IOD',
    url: 'https://www.ncei.noaa.gov/products/optimum-interpolation-sst',
  },
  {
    id: 'usdm',
    name: 'US Drought Monitor',
    agency: 'NDMC / USDA / NOAA',
    scope: 'Weekly US drought severity polygons',
    url: 'https://droughtmonitor.unl.edu/',
  },
  {
    id: 'nsidc',
    name: 'Sea Ice Index',
    agency: 'NSIDC',
    scope: 'Arctic & Antarctic sea-ice extent',
    url: 'https://nsidc.org/data/seaice_index',
  },
  {
    id: 'rutgers',
    name: 'Global Snow Lab',
    agency: 'Rutgers University',
    scope: 'Northern Hemisphere snow cover',
    url: 'https://climate.rutgers.edu/snowcover/',
  },
];

export const SOURCE_URLS = Object.fromEntries(DATA_SOURCES.map((s) => [s.id, s.url])) as Record<string, string>;

export function formatSourceDate(iso?: string | null): string | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}
