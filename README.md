<p>
  <img src="hub/public/icon.svg" alt="Probably Hub" width="64" height="64">
  <img src="public/icon.svg" alt="The Weather, Probably" width="64" height="64">
  <img src="season/public/icon.svg" alt="The Season, Probably" width="64" height="64">
  <img src="climate/public/icon.svg" alt="The Climate, Probably" width="64" height="64">
  <img src="sky/public/icon.svg" alt="The Sky, Probably" width="64" height="64">
  <img src="ocean/public/icon.svg" alt="The Ocean, Probably" width="64" height="64">
  <img src="air/public/icon.svg" alt="The Air, Probably" width="64" height="64">
  <img src="ground/public/icon.svg" alt="The Ground, Probably" width="64" height="64">
  <img src="trip/public/icon.svg" alt="The Trip, Probably" width="64" height="64">
  <img src="mountain/public/icon.svg" alt="The Mountain, Probably" width="64" height="64">
</p>

# Probably — Earth & Weather PWA Suite

A suite of mobile-first Earth and weather PWAs spanning hours to centuries—combining global forecasts, seasonal outlooks, climate projections, aurora & stargazing, ocean surf, air quality, live hazards, road-trip weather, and alpine ski/hiking forecasts—powered by WebGL2 scalar heatmaps, seamless global meridian wrapping, animated wind-particle streamlines, MapLibre GL, OpenFreeMap vector tiles, and static quantized `.i16.gz` grids + public-domain scientific feeds.

Install the unified **[Probably Hub](https://probably-apps.pages.dev)** to your Home Screen for full-screen standalone access to all 9 apps under one origin (with a 1-tap Hub switcher button in every app's top bar and automatic shared Saved Places, Home location, units, theme, and language), or install any app individually.

---

## 1. The Suite at a Glance

| App | Horizon / Scope | Hub Subpath | Standalone URL | Local Dev |
|---|---|---|---|---|
| **Probably Hub** (`hub/`) | Unified launcher for all 9 apps | `/` | `https://probably-apps.pages.dev` | `npm run dev:hub` (`:5170`) |
| **The Weather, Probably** (`src/`) | Hours – 15 days global NWP, radar, satellite, alerts | `/weather/` | `https://the-weather-probably.pages.dev` | `npm run dev` (`:5173`) |
| **The Season, Probably** (`season/`) | Weeks 2 – 9 months terciles, ENSO, Polar Vortex, MJO, 30y history | `/season/` | `https://the-season-probably.pages.dev` | `npm run dev:season` (`:5174`) |
| **The Climate, Probably** (`climate/`) | 1950–2100 CMIP6 projections, climate analog cities, warming stripes | `/climate/` | `https://the-climate-probably.pages.dev` | `npm run dev:climate` (`:5175`) |
| **The Sky, Probably** (`sky/`) | Tonight – 27d clear-sky aurora, solar wind, Kp, stargazing | `/sky/` | `https://the-sky-probably.pages.dev` | `npm run dev:sky` (`:5176`) |
| **The Ocean, Probably** (`ocean/`) | Hours – 7d waves, swell, currents, SST, NOAA tides, surf windows | `/ocean/` | `https://the-ocean-probably.pages.dev` | `npm run dev:ocean` (`:5177`) |
| **The Air, Probably** (`air/`) | Hours – 5d PM2.5/PM10/dust, full US AQI, O₃/NO₂, pollen, wildfires | `/air/` | `https://the-air-probably.pages.dev` | `npm run dev:air` (`:5178`) |
| **The Ground, Probably** (`ground/`) | Live USGS quakes, NASA EONET volcanoes/fires/floods, GloFAS rivers | `/ground/` | `https://the-ground-probably.pages.dev` | `npm run dev:ground` (`:5179`) |
| **The Trip, Probably** (`trip/`) | Time-shifted road-trip corridor weather & 48h departure optimizer | `/trip/` | `https://the-trip-probably.pages.dev` | `npm run dev:trip` (`:5180`) |
| **The Mountain, Probably** (`mountain/`) | Ski, snowpack, elevation-split forecasts, avalanche danger & hiking windows | `/mountain/` | `https://the-mountain-probably.pages.dev` | `npm run dev:mountain` (`:5181`) |

---

## 2. Run & Build Locally

```bash
npm install
npm test                    # Runs all 23 Vitest test suites (225 tests)
npm run dev                 # The Weather, Probably at http://localhost:5173
npm run dev:hub             # Probably Hub at http://localhost:5170
npm run dev:season          # The Season, Probably at http://localhost:5174
npm run dev:climate         # The Climate, Probably at http://localhost:5175
npm run dev:sky             # The Sky, Probably at http://localhost:5176
npm run dev:ocean           # The Ocean, Probably at http://localhost:5177
npm run dev:air             # The Air, Probably at http://localhost:5178
npm run dev:ground          # The Ground, Probably at http://localhost:5179
npm run dev:trip            # The Trip, Probably at http://localhost:5180
npm run dev:mountain        # The Mountain, Probably at http://localhost:5181
```

### Unified Same-Origin Hub Build vs. Standalone Builds

```bash
npm run build:hub:all       # Builds Hub + all 9 apps under dist-hub/<app>/ (same origin)
npm run build               # Standalone Weather -> dist/
npm run build:season        # Standalone Season -> dist-season/
npm run build:climate       # Standalone Climate -> dist-climate/
npm run build:sky           # Standalone Sky -> dist-sky/
npm run build:ocean         # Standalone Ocean -> dist-ocean/
npm run build:air           # Standalone Air -> dist-air/
npm run build:ground        # Standalone Ground -> dist-ground/
npm run build:trip          # Standalone Trip -> dist-trip/
npm run build:mountain      # Standalone Mountain -> dist-mountain/
```

- Every Vite config supports `VITE_BASE_PATH` and `VITE_OUT_DIR`. When `build:hub:all` runs (`scripts/build_hub_all.mjs`), all 9 apps are built under `/weather/`, `/season/`, `/climate/`, `/sky/`, `/ocean/`, `/air/`, `/ground/`, `/trip/`, and `/mountain/` inside `dist-hub/`.
- Because all 9 apps share the `probably-apps.pages.dev` origin and `scope: "/"` in `hub/public/manifest.json`, iOS Safari and Android Chrome keep every app full-screen in standalone mode and automatically share `localStorage` across apps. When running under a Hub subpath (`import.meta.env.BASE_URL !== '/'`), `src/components/TopBar.tsx` displays a 4-square **All Apps** button at the top-left to return to `/`.
- Set `VITE_DATA_BASE_URLS`, `VITE_SEASON_DATA_URLS`, or `VITE_CLIMATE_DATA_URL` to use live cloud grids, or set `WEATHER_DATA_DIR` / `SEASON_DATA_DIR` / `CLIMATE_DATA_DIR` (default `./data`) to serve local static `.i16.gz` grids under `/data`.

### Languages & PWA Icons

- **Languages:** English, German, Spanish, French, Italian, Portuguese, Simplified Chinese, Japanese, and Korean. The apps follow the device's language and can be changed in Settings. To add a language, translate `src/i18n/de.ts`, `season/i18n/de.ts`, and `climate/i18n/de.ts`, register it in each `i18n/index.ts`, and add its GeoNames code to `APP_LANGUAGES` in `pipeline/build_cities.py`. NWS alerts are shown in English, as issued.
- **Home Screen Icons:** Every app includes SVG + crisp PNG icons (`apple-touch-icon.png` 180×180, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) for iOS Safari *Add to Home Screen* and Android Chrome *Install App*. Regenerate icons with `scripts/generate_icons.py`, `scripts/generate_season_icons.py`, and `scripts/generate_suite_icons.py`.

---

## 3. Apps & Pipelines

### 3.1 The Weather, Probably (`src/`, `notify/`, `site/`, `timer/`)

Worldwide hours-to-15-day weather map powered by static quantized `.i16.gz` NWP grids hosted on free Cloudflare Pages projects (`theweatherprobably-<gfs|ecmwf|hrrr|aifs|nbm|hrdps|icon|wave|aero|outlook>.pages.dev`):

- **Models & Auto Picker:** `src/weather/auto.ts` picks HRRR (3 km CONUS, hourly, 15-min rain up to 8h, lightning, hail, smoke) → NBM (2.5 km CONUS, 11-day) in the US, HRDPS (2.5 km, 2-day) in Canada, ICON-EU (7 km, 5-day) in Europe, and ECMWF IFS (0.25°, 15-day) / AIFS (ECMWF AI, 15-day) / GFS (0.25°) globally.
- **Chance of Rain, UV & Usual Temperature (`outlook`):** GEFS 31-member rain/snow chances (NBM in US place cards), GFS cloud-adjusted UV index, and GFS temperature compared against 1990–2019 ERA5 normals.
- **Live Radar, Satellite & Hurricanes:** RainViewer / IEM NEXRAD radar, 5-satellite NASA GIBS + EUMETSAT mosaic (≥65 min delayed per EUMETSAT policy), NHC Atlantic & E/C Pacific hurricane tracks, and WPC surface fronts.
- **Sky, Sea, Tides & Air sections:** Sun/moon/aurora (NOAA SWPC Kp), GFS-Wave sea & surf within 65 km, NOAA CO-OPS tides (`src/weather/tides.txt` via `pipeline/build_tides.py`), and GEFS-Aerosols PM2.5/PM10/dust.
- **Push Notifications (`notify/`, `site/`):** Cloudflare Worker with one Durable Object per device for NWS alerts, rain starting within 2 hours, and optional morning summaries (~300 devices within the free 100k req/day tier).
- **Grid Storage Layout (`forecast/<model>/<run>/`):**
  - `<layer>/<HHH>.i16.gz` — full grid (zoomed-in map)
  - `half/<layer>/<HHH>.i16.gz` — every 2nd grid point (~30% size; wide views, playback, wind & isobars)
  - `points/<row>_<col>.i16.gz` — 16×16 (20×20 for NBM/HRDPS) all-hour place blocks
  - Optional Cloudflare R2 output supported via `pipeline/ingest_grib.py` and `pipeline/sync_r2.py`.

### 3.2 The Season, Probably (`season/`)

Weeks 2–5 and months 1–9 outlooks and climate signals on 1° global quantized `.i16.gz` grids (`theseasonprobably-<s2s|seasonal|c3s|signals|climate|history>.pages.dev`):

- **Outlooks & Skill:** CPC-style tercile probability maps (below / near / above usual, 40% Equal Chances threshold), rounded anomalies + 1991–2020 normals, C3S 9-model / CFSv2 / GEFS 35-day model agreement, and local RPSS reforecast skill ("How sure").
- **Climate Signals & History:** Daily ENSO status & Niño 3.4 plume, Polar Vortex (`U10 @ 60°N`) 35-day plume & Major SSW chance, MJO (NOAA PSL ROMI), AO/NAO/IOD/SAM/PNA/QBO, sea ice, snow cover, US Drought Monitor, soil moisture, OISST v2.1 SST anomalies, NOAA CPC official outlooks, and Past 30 Years ERA5 history & analog years.
- **Pipelines:** `pipeline/ingest_longrange.py`, `pipeline/ingest_seasonal.py`, `pipeline/ingest_c3s.py`, `pipeline/ingest_signals.py`, `pipeline/ingest_history.py`, `pipeline/build_gefs_climate.py`, `pipeline/build_skill.py`.

### 3.3 The Climate, Probably (`climate/`)

Decades-ahead climate projections (1950–2100) on 1° global quantized `.i16.gz` grids (`theclimateprobably-data.pages.dev`):

- **Scenarios & Decades:** **SSP2-4.5** (Middle Road) and **SSP5-8.5** (High Emissions) across the **2030s, 2050s, 2070s, and 2090s** vs. 1985–2014 baseline, plus inline **SSP2-4.5 vs. SSP5-8.5 warming-avoided** readout.
- **Layers & Extremes:** Annual warming, summer warming, winter warming, precipitation change (%), hot days (≥35 °C / 95 °F), frost nights (≤0 °C / 32 °F), and dry-day shifts.
- **Climate Analog Cities & Stripes:** Matches any place's projected future climate to a present-day reference city (with an interactive map link), renders per-place **Local Warming Stripes (1950–2100)**, **1950–2100 Warming Trajectory** cones, and Global Warming Stripes (1950–2025).
- **Pipeline:** `pipeline/ingest_climate.py` streams public-domain **NASA NEX-GDDP-CMIP6** from AWS Open Data (`s3://nex-gddp-cmip6`, unsigned) and supports `--synthetic-out ./data` (~528 KB) for instant local preview and `--self-test`.

### 3.4 The Sky, Probably (`sky/`)

Live space weather, aurora, and stargazing map:

- **Clear-Sky Aurora WebGL2 Layer:** Multiplies live NOAA SWPC **OVATION Prime** aurora probability by clear-sky fraction from `theweatherprobably-gfs.pages.dev` cloud grids, alongside raw OVATION and live Astronomical Night layers.
- **Space Weather & Stargazing:** 3-day planetary **Kp bar chart** & timeline slider, 2-hour **IMF Bz sparkline**, DSCOVR solar wind speed/density, NOAA G/R/S storm scales, 18-hour cloud-adjusted stargazing bar, moon illumination/phase, geomagnetic latitude, and upcoming meteor showers.

### 3.5 The Ocean, Probably (`ocean/`)

Global marine, surf, and coastal outlook map:

- **Wave & Swell Grids:** Reads live `theweatherprobably-wave.pages.dev` GFS-Wave 0.25° WebGL2 grids (significant wave height, primary swell height, peak wave period) with an hourly forecast slider.
- **Point Marine, Tides & Surf Windows:** Decodes self-hosted `theweatherprobably-wave.pages.dev` point blocks for wave height, swell, period, direction, and SST, wires live **NOAA CO-OPS 24-hour Tide Curves** (`src/weather/tides.ts`), and scores a 5-day **Surf Window** chart.

### 3.6 The Air, Probably (`air/`)

Global air quality and wildfire smoke map:

- **Plume Grids & Active Fires:** Reads live `theweatherprobably-aero.pages.dev` GEFS-Aerosols WebGL2 grids (PM2.5, PM10, dust) and overlays clickable **NASA EONET** active wildfire markers.
- **US EPA AQI & Cleanest Window:** Decodes self-hosted GEFS-Aerosols point blocks, computes US EPA AQI from PM2.5/PM10, renders a 48-hour color-coded AQI bar chart, and highlights the **cleanest 3-hour outdoor window** today.

### 3.7 The Ground, Probably (`ground/`)

Live geophysical and hydrological hazards map:

- **Earthquakes & Natural Events:** Live **USGS** earthquakes with `24h / 7d / 30d` and `M2.5+ / M4.5+` filters, plus live **NASA EONET** volcanoes, wildfires, and floods—all clickable for depth, time, tsunami flags, and official USGS/EONET links.
- **7-Day Rainfall Runoff Hydrograph:** Decodes self-hosted NOAA GFS point blocks for any tapped location to show 7-day daily precipitation runoff risk against baseline flow.

### 3.8 The Trip, Probably (`trip/`)

Time-shifted road-trip corridor weather planner:

- **Corridor & Arrival-Time Weather:** Builds corridor waypoints between Start (A) and End (B) (with optional self-hosted OSRM via `VITE_OSRM_BASE_URL`) and decodes self-hosted **NOAA GFS** point blocks at the exact arrival hour of each waypoint.
- **Departure-Time Optimizer:** Scans departure offsets (`Now`, `+3h`, `+6h`, `+12h`, `+24h`, `+48h`) to recommend the driest/calmest departure window, alongside a color-coded hazard strip and route map.

### 3.9 The Mountain, Probably (`mountain/`)

Alpine ski, snowpack, and hiking weather map:

- **Snow & Ridge Grids + Terrain Hillshade:** Reads live `theweatherprobably-gfs.pages.dev` WebGL2 grids (`snowdepth`, `snowtotal`, `gust`, `temp2m`) layered with public-domain **AWS Terrain Tiles** hillshade and true elevation decoding.
- **Ski & Hike Modes:** Elevation-split Base / Mid / Summit temperatures, wind chill, and snow-line phase; 24h / 72h / 7d snowfall, powder quality, and lift-hold wind risk; best 3-hour hiking window, local daylight/sunset math, trail-condition proxies, and **USFS National Avalanche Center** danger zones.

---

## 4. Cloud Hosting & Automated Workflows

All apps and static forecast grids deploy to **Cloudflare Pages** projects (unlimited bandwidth, 20,000 files / 25 MiB per file) via GitHub Actions on a public repository:

1. Add repository **Secrets** in GitHub (**Settings → Secrets and variables → Actions**):
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN` (**Account → Cloudflare Pages → Edit** and **Account → Workers Scripts → Edit**)
   - `DISPATCH_TOKEN` (fine-grained GitHub token for this repo with **Actions → Read and write**, used by `timer/` to trigger weather ingests on time)
   - Optional: `CDS_API_KEY` (free Copernicus CDS key for C3S seasonal ensembles and ERA5 history)
2. Automated GitHub Actions workflows (`.github/workflows/`):
   - **App deployments:** `deploy-hub.yml` (unified Hub + all 9 subpath apps), `deploy-pages.yml` (Weather + `notify/` Worker), `deploy-season.yml`, `deploy-climate.yml`, `deploy-sky.yml`, `deploy-ocean.yml`, `deploy-air.yml`, `deploy-ground.yml`, `deploy-trip.yml`, `deploy-mountain.yml`, and `deploy-timer.yml`.
   - **Data ingestion & monitoring:** `ingest-weather.yml`, `ingest-longrange.yml`, `ingest-c3s.yml`, `ingest-signals.yml`, `ingest-history.yml`, `build-model-climate.yml`, `build-climate-fast.yml`, `build-climate-projections.yml`, and `check-data-age.yml`.

---

## 5. Data Sources & Licenses

Copyright (c) 2027 simply-random. [All rights reserved](LICENSE): the code is public to read, but may not be reused without written permission. The data, maps, and icons below keep their own licenses:

- **NOAA GFS, HRRR, NBM, GEFS, GFS-Wave, GEFS-Aerosols, CFSv2, CPC NMME & GHCN-CAMS, CPC Indices & Outlooks, NOAA OISST v2.1, NOAA IMS Snow, NOAA PSL ROMI, NHC Hurricane Tracks, WPC Fronts, CO-OPS Tides, NWS Alerts, and SWPC Space Weather (OVATION, Kp, DSCOVR, Scales):** U.S. Government Public Domain.
- **NASA NEX-GDDP-CMIP6, NASA GISTEMP v4, NASA GIBS, and NASA EONET:** U.S. Government Public Domain / NASA Earth Science Data.
- **USGS Earthquake Hazards Program:** U.S. Government Public Domain.
- **ECMWF IFS & AIFS Open Data:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (contains modified ECMWF Open Data; ECMWF does not endorse this project).
- **Copernicus ERA5 & C3S Seasonal Multi-System:** Contains modified Copernicus Climate Change Service information ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)); neither the European Commission nor ECMWF is responsible for any use of it.
- **ICON-EU:** Deutscher Wetterdienst (DWD), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified.
- **HRDPS:** Environment and Climate Change Canada, under its [data servers end-use licence](https://eccc-msc.github.io/open-data/licence/readme_en/), modified.
- **AWS Terrain Tiles (Mapzen Terrarium DEM):** Public-domain / open elevation data via AWS Open Data.
- **USFS National Avalanche Center (Avalanche.org):** U.S. Government Public Domain.
- **EUMETSAT Meteosat Imagery:** Contains modified EUMETSAT Meteosat data 2026 (≥65 min delay per EUMETSAT policy).
- **NSIDC Sea Ice Index v4.0:** Fetterer, F., K. Knowles, W. N. Meier, M. Savoie, and A. K. Windnagel. 2025. *Sea Ice Index, Version 4*. Boulder, Colorado USA. NSIDC.
- **US Drought Monitor:** Produced jointly by NDMC, USDA, and NOAA (public data).
- **Vector Basemaps (OpenFreeMap / OpenStreetMap):** © OpenStreetMap contributors ([ODbL](https://opendatacommons.org/licenses/odbl/)).
- **Live Global Radar Tiles:** RainViewer & Iowa Environmental Mesonet (IEM NEXRAD fallback).
- **City Search:** [GeoNames](https://www.geonames.org) places of 5,000+ people ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), rebuilt via `pipeline/build_cities.py`.
- **Icons:** Mostly [Lucide](https://lucide.dev) (ISC License), in `src/components/Icon.tsx`.
