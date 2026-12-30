<p>
  <img src="public/icon.svg" alt="The Weather, Probably" width="96" height="96">
  <img src="season/public/icon.svg" alt="The Season, Probably" width="96" height="96">
  <img src="climate/public/icon.svg" alt="The Climate, Probably" width="96" height="96">
</p>

# The Weather, Probably — Free Public Worldwide Weather PWA

A **$0/month, cloud-hosted, zero-credit-card** mobile-first weather map powered by WebGL2 scalar heatmaps, seamless global meridian wrapping, animated wind-particle streamlines, MapLibre GL, OpenFreeMap vector tiles, forecasts for any place, and static quantized `.i16.gz` NWP grids hosted on Cloudflare Pages (worldwide GFS 0.25°, worldwide ECMWF IFS 0.25°, and 3 km US HRRR).

This repository also hosts its sister PWA, **[The Season, Probably](#4-the-season-probably--weeks--months-ahead-sister-pwa)** (`https://the-season-probably.pages.dev`), for weeks 2–5 and months 1–9 outlooks and climate signals.

## 1. Run Locally

```bash
npm install
npm run dev
npm test
```

- Opens at `http://localhost:5173`.
- Set `VITE_DATA_BASE_URLS` to use live cloud grids, or set `WEATHER_DATA_DIR` (defaults to `./data`) to serve static `.i16.gz` grids under `/data`.

### Languages

English, German, Spanish, French, Italian, Portuguese, Simplified Chinese, Japanese and Korean. The app follows the device's language; it can be changed under Settings. To add one:

1. Copy `src/i18n/de.ts`, translate it, and list it in `src/i18n/index.ts` (`LANGUAGES` and `LOADERS`). The type check fails if any text is missing.
2. Add its GeoNames code to `APP_LANGUAGES` in `pipeline/build_cities.py` and rerun that script for place names.

NWS alerts are shown in English, as issued.

## 2. Cloud Hosting & Automated Ingestion ($0/Month, No Credit Card)

The PWA and the forecast grids are deployed to **free Cloudflare Pages** projects (unlimited bandwidth, 20,000 files / 25 MiB per file):

- **App:** `https://the-weather-probably.pages.dev`
- **GFS 0.25° Global:** `https://theweatherprobably-gfs.pages.dev`
- **ECMWF 0.25° Global:** `https://theweatherprobably-ecmwf.pages.dev`
- **HRRR 3 km CONUS:** `https://theweatherprobably-hrrr.pages.dev`
- **AIFS, NBM, HRDPS and ICON-EU:** `https://theweatherprobably-<aifs|nbm|hrdps|icon>.pages.dev`
- **Waves and particles:** `https://theweatherprobably-<wave|aero>.pages.dev`
- **Chance of rain, UV and usual temperature:** `https://theweatherprobably-outlook.pages.dev`

### Setup
1. Push this repo to a **public** GitHub repo (unlimited free GitHub Actions minutes).
2. Add three repository **Secrets** in GitHub (**Settings → Secrets and variables → Actions**):
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_API_TOKEN` (API token with **Account → Cloudflare Pages → Edit** and **Account → Workers Scripts → Edit**)
   - `DISPATCH_TOKEN` (GitHub fine-grained token for this repository only, with **Actions → Read and write**). It expires on the date you pick: replace the secret before then and run the timer's deploy workflow by hand.
3. Automated workflows handle everything:
   - [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) builds and deploys the PWA to `the-weather-probably.pages.dev` with `VITE_DATA_BASE_URLS` pointing at the data projects.
   - [.github/workflows/ingest-weather.yml](.github/workflows/ingest-weather.yml) looks for new complete runs three times an hour and publishes only the models that have one, about 1,770 uploads a month. Pages' free plan allows 500 *builds* a month; its description suggests that uploads built elsewhere don't count, but Cloudflare doesn't say so outright. If an upload is refused twice, GitHub emails you, that model waits 4 hours, and HRRR goes back to every 4 hours until a day has passed without a refusal. GitHub can start scheduled jobs hours late, so frequent checks matter more than exact times:
     - **GFS 0.25° Global:** 4 runs/day
     - **ECMWF 0.25° Global (15-day):** 2 runs/day
     - **HRRR 3 km CONUS:** every hour
     - **AIFS 0.25° Global (ECMWF's AI model, 15-day, 6-hourly):** 4 runs/day
     - **NBM 2.5 km CONUS (NOAA's blend of many models, 11-day):** 4 runs/day
     - **HRDPS 2.5 km Canada and the northern US (2-day):** 4 runs/day
     - **ICON-EU 7 km Europe (5-day):** 4 runs/day
     - **GFS-Wave 0.25° oceans (7-day, 3-hourly):** 4 runs/day
     - **GEFS-Aerosols 0.25° Global (5-day, 3-hourly):** 4 runs/day
     - **Outlook, from GEFS and GFS 0.25° Global (10-day, 6-hourly):** 4 runs/day
   - [.github/workflows/deploy-timer.yml](.github/workflows/deploy-timer.yml) deploys [timer/](timer/), a small Cloudflare Worker that starts the ingest workflow at 17, 37 and 57 past each hour, because GitHub's own schedule can be hours late. GitHub's schedule stays as a backup.
   - [.github/workflows/check-data-age.yml](.github/workflows/check-data-age.yml) checks the live data every six hours and fails when it is too old or can't be read (`MAX_AGE_H` in `pipeline/check_age.py`), so GitHub emails you.
4. **Install on iOS / Android:** Open `https://the-weather-probably.pages.dev` on your phone → **Share → Add to Home Screen** (iOS) or **Install App** (Android).

### How Auto Picks a Model

Until the user picks a model, `src/weather/auto.ts` picks one for the selected place: HRRR then NBM in the US, HRDPS in Canada, ICON-EU in Europe, and ECMWF elsewhere and after those end (GFS last). It passes over models whose next run is overdue, that end before the time asked for, or that lack the layer on the map. These are rules of thumb, not measured accuracy.

### Rain in the Next Hours

HRRR also publishes rain in steps of 15 minutes. Where the place's forecast comes from HRRR, `src/weather/soon.ts` puts the ones up to eight hours from the start of the run in place of the hours, so the card can say "Rain from about 3:15 PM until about 6:45 PM", and draws the next three hours. They are amounts over each quarter, not snapshots, so short showers count. They are only in the place files (`rain15`), and a run without them still works.

### Lightning, Hail and Smoke

HRRR only. Lightning is the model's highest flash rate of each hour (lightning threat 3, in flashes per km² and five minutes), hail the largest size at the ground from HAILCAST, and smoke the fine particles from fires 8 m above the ground.

### Chance of Rain, UV and Usual Temperature

The `outlook` data set has three things that no single model run gives:

- **Chance of rain or snow** in each 6 hours: the share of GEFS's 31 runs with at least 0.5 mm. In the US, the forecast for a place uses NOAA's NBM chances instead, which are more exact; the map always shows GEFS. Chances are rounded to 5%.
- **UV index** from GFS, clouds included. The place files hold it without the height of the sun, so that `src/weather/outlook.ts` can work out every hour between the 6-hourly steps.
- **Compared with usual:** GFS's temperature minus the mean for that day and hour in 1990–2019, from ERA5. The card mentions a day that is at least 4 °C (7 °F) warmer or colder.

### Satellite and Hurricanes

- **Satellite** (`src/weather/satellite.ts`), beside the radar under Live, puts the pictures of five satellites together: NASA's GIBS for the Americas and the Pacific, EUMETSAT for Europe, Africa and India. It shows six, half an hour apart. All are at least 65 minutes old, because [EUMETSAT's data policy](https://www-cdn.eumetsat.int/files/2026-01/45173%20-%20Data_Policy.pdf) makes them free only after an hour. Don't shorten that.
- **Hurricane tracks** (`src/weather/storms.ts`) come from the National Hurricane Center: position, forecast, cone, and coasts with warnings. They cover the Atlantic and the eastern and central Pacific, not typhoons or cyclones elsewhere.

### Sky, Sea and Air

The full forecast has four more sections:

- **Tonight's sky** is worked out in the app (`src/weather/sky.ts`): sun, moon and darkness from formulas, clouds from the place's forecast. Only the aurora needs a download, NOAA's Kp forecast. The chance of seeing it is a rule of thumb from the place's magnetic latitude.
- **Sea & surf** comes from the `wave` data set and shows the closest sea point within 65 km and how far off it is: the model has no water in fjords and bays. Water temperature is the surface temperature in GFS.
- **Tides** (`src/weather/tides.ts`) are NOAA's predictions for the closest of its 3,500 stations, up to 40 km away, so only for the US and its territories. The app draws the curve between high and low water. Rebuild the station list, `src/weather/tides.txt`, with `python pipeline/build_tides.py`.
- **Particle pollution** comes from the `aero` data set: PM2.5, PM10 and dust, but no ozone or other gases. The level is the US EPA's, for the mean of 24 hours.

Saved places are kept on the device. **Edit** in the saved list exports them to a file and imports them on another device, adding to the places already there.

The saved list also says what is coming up at each place (`src/weather/notices.ts`): aurora in a clear, dark sky, particle levels that are unhealthy at least for sensitive groups, and swell of 3 m or more within 35 km. It is worked out while the app is open; these aren't sent as notifications.

`wave`, `aero` and `outlook` (`EXTRA_MODELS` in `src/weather/types.ts`) aren't offered as models. Their map layers always come from them, and the place's weather still comes from the weather model.

### Notifications

Under Settings, a device can ask to be told about NWS warnings and watches (US only) and about rain or snow starting within two hours, for up to 10 places. It can also ask for a summary of the day, at an hour from 5 to 9 AM, for the first of those places; this is off until chosen. On iPhones this only works from the home-screen icon.

- [notify/](notify/) is a Cloudflare Worker with one Durable Object per device. The object keeps the device's places and wakes itself up: every 5 minutes for alerts, every 30 for rain, and at the hour chosen for the summary. It runs the app's own forecast code, always with Auto's models. There is no list of devices.
- Each alert is sent once, with one message for all the places it covers. From 10 PM to 7 AM on the device's clock, only severe alerts about what is happening now are sent.
- The key that signs the messages is made on first use and stays in a Durable Object. If it is lost, devices subscribe again the next time the app is opened.
- [site/](site/) connects the app's own address (`/api/push`) to the Worker, which has no public address. It is a folder of its own so that the data projects are deployed without it.
- Everything is deleted when the user turns notifications off, or when the push service says that the app is gone from the device.
- The free plan's 100,000 requests a day are enough for about 300 devices with alerts.

To try it locally, build the app with `VITE_DATA_BASE_URLS`, then run `npx wrangler@4 dev` in `notify/` and `npx wrangler@4 pages dev --service NOTIFY=the-weather-probably-notify` in `site/`.

### How a Run Is Stored

Everything is under `forecast/<model>/<run>/`, described by its `manifest.json`:

| Files | Holds | Used for |
|---|---|---|
| `<layer>/<HHH>.i16.gz` | one hour, whole grid | the map, zoomed in |
| `half/<layer>/<HHH>.i16.gz` | one hour, every second grid point (about 30% of the size) | wide views, playback, wind and isobars |
| `points/<row>_<col>.i16.gz` | every hour and layer for a 16×16 block of cells (20×20 for NBM and HRDPS) (without wind above 10 m, totals, snow, cloud heights, visibility, storm energy, lightning, hail and smoke) | the forecast for one place, in one download |

All three hold the same rounded values, so a place's forecast matches the map. Relative humidity isn't stored: the app works it out from temperature and dew point. Rain and snow are stored as totals since the start of the run, and the app subtracts two of them for the last 3 or 24 hours. New snow comes from HRRR and NBM themselves; for the others it is estimated as ten times the depth of its water. Visibility comes from HRRR, GFS and NBM only, and NBM has no pressure. Storm energy is the CAPE of the most unstable air near the ground in HRRR, GFS and ECMWF, of air rising from the surface in NBM and HRDPS, and of the mixed lowest layer in ICON-EU, whose numbers are lower; AIFS has none. HRDPS has no thunderstorms in its Weather layer, and neither do ECMWF and AIFS. NBM's rain after 36 hours comes in 6-hour amounts, spread evenly over them. ICON-EU's triangles are put on a regular 0.0625° grid. Raise `FORMAT` in `ingest_grib.py` when the layout changes; the live runs are then republished on the next check.

The app opens with HRRR, or with GFS when the place is outside the HRRR area. If a regional model is picked for a place it doesn't cover, the forecast still comes from the GFS run, and the app says so.

### Optional: Use Cloudflare R2 Instead

`pipeline/ingest_grib.py` (without `--out-dir`) and `pipeline/sync_r2.py` also support Cloudflare R2 with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET`. Place files are not uploaded there, because thousands of small files per run would exceed R2's free write quota, so the app has a map but no place forecasts when it reads from R2.

## 3. Data Sources & Licenses

Copyright (c) 2026 simply-random. [All rights reserved](LICENSE): the code is public to read, but may not be reused without written permission. The data, map and icons below keep their own licenses.

- **NOAA GFS, HRRR, NBM & NWS Alerts** (alert outlines from NOAA's watch/warning map service): U.S. Government Public Domain.
- **NOAA GFS-Wave and GEFS-Aerosols:** U.S. Government Public Domain.
- **NOAA GEFS** (chance of rain), **GFS** (UV index), **National Hurricane Center** (hurricane tracks) and **CO-OPS** (tides): U.S. Government Public Domain.
- **Usual temperatures:** ERA5 means for 1990–2019 from [WeatherBench 2](https://github.com/google-research/weatherbench2). Contains modified Copernicus Climate Change Service information; neither the European Commission nor ECMWF is responsible for any use of it.
- **Satellite pictures:** We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS). Contains modified EUMETSAT Meteosat data 2026.
- **Aurora:** Kp forecast from NOAA's Space Weather Prediction Center: U.S. Government Public Domain.
- **Weather fronts:** coded surface front bulletins from NOAA's Weather Prediction Center, through the NWS API: U.S. Government Public Domain.
- **ECMWF IFS and AIFS Open Data:** Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (contains modified ECMWF Open Data; ECMWF does not endorse this project).
- **ICON-EU:** Deutscher Wetterdienst (DWD), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), modified.
- **HRDPS:** Environment and Climate Change Canada, under its [data servers end-use licence](https://eccc-msc.github.io/open-data/licence/readme_en/), modified.
- **Vector Basemaps (OpenFreeMap / OpenStreetMap):** © OpenStreetMap contributors ([ODbL](https://opendatacommons.org/licenses/odbl/)).
- **Live Global Radar Tiles:** RainViewer (worldwide) & Iowa Environmental Mesonet (IEM NEXRAD fallback).
- **City search:** [GeoNames](https://www.geonames.org) places of 5,000+ people ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), served with the app. Rebuild `src/weather/cities*.txt` with `python pipeline/build_cities.py`.
- **Wider place search (only on request):** Photon by komoot, © OpenStreetMap contributors ([ODbL](https://opendatacommons.org/licenses/odbl/)).
- **Icons:** mostly [Lucide](https://lucide.dev) (ISC License), in `src/components/Icon.tsx`.

## 4. The Season, Probably — Weeks & Months Ahead (Sister PWA)

<img src="season/public/icon.svg" alt="The Season, Probably" width="64" height="64">

A second PWA in this repository (`season/`, deployed to `https://the-season-probably.pages.dev`) for **weeks 2–5 and months 1–9** in the same spirit: $0/month on Cloudflare Pages, 1° global quantized `.i16.gz` grids, 9 languages, CPC-style tercile probability maps (below / near / above usual, with a 40% Equal Chances threshold), rounded anomalies + usual temperatures on the place card, expandable 9-month timeline, C3S/CFSv2 model agreement, local reforecast skill ("How sure"), desktop hover readout, keyboard shortcuts (`←`/`→`, `T`/`P`, `Esc`), shareable URL hashes, and Saved Places summaries with import/export compatible with *The Weather, Probably*.

```bash
npm run dev:season      # http://localhost:5174
npm run build:season    # builds dist-season/
```

### Pipelines & Workflows
- [.github/workflows/deploy-season.yml](.github/workflows/deploy-season.yml): builds and deploys `dist-season/` to `the-season-probably.pages.dev`.
- [pipeline/build_gefs_climate.py](pipeline/build_gefs_climate.py) & [.github/workflows/build-model-climate.yml](.github/workflows/build-model-climate.yml): one-off 2000–2019 GEFSv12 weekly reforecast terciles (`theseasonprobably-climate.pages.dev`).
- [pipeline/build_skill.py](pipeline/build_skill.py) & [.github/workflows/build-climate-fast.yml](.github/workflows/build-climate-fast.yml): fast standalone builder for RPSS skill grids ("How sure" & low-skill map masking), 12 monthly normal temperature grids (`usual 34 °F`), and 1981–2018 empirical El Niño / La Niña warm-fraction composites (`theseasonprobably-climate.pages.dev`).
- [pipeline/ingest_longrange.py](pipeline/ingest_longrange.py), [pipeline/ingest_seasonal.py](pipeline/ingest_seasonal.py) & [.github/workflows/ingest-longrange.yml](.github/workflows/ingest-longrange.yml): daily GEFS 35-day lagged ensemble (`theseasonprobably-s2s.pages.dev`) and daily CFSv2 10-day lagged seasonal ensemble calibrated against CPC NMME 1992–2019 climatology + Niño 3.4 plume (`theseasonprobably-seasonal.pages.dev`).
- [pipeline/ingest_c3s.py](pipeline/ingest_c3s.py) & [.github/workflows/ingest-c3s.yml](.github/workflows/ingest-c3s.yml): monthly Copernicus C3S 9-model seasonal ensemble for months 1–6 (`theseasonprobably-c3s.pages.dev`; requires free `CDS_API_KEY` repo secret; skips cleanly without it and falls back to CFSv2).
- [pipeline/ingest_signals.py](pipeline/ingest_signals.py) & [.github/workflows/ingest-signals.yml](.github/workflows/ingest-signals.yml): daily ENSO status, Polar Vortex (`U10 @ 60°N`) 35-day plume & Major SSW chance, AO/NAO, MJO (NOAA PSL ROMI), Teleconnections (IOD, SAM/AAO, PNA, QBO 50 hPa), Past 30 days 2m temperature anomaly (GFS 1° analysis vs NMME normals), sea ice, snow cover, US Drought Monitor, soil moisture, OISST v2.1 SST anomalies, and NOAA CPC official outlooks (6–10d, 8–14d, Weeks 3–4, and Seasons 1–7 with clickable contour labels) with automatic carry-forward on transient upstream failures (`theseasonprobably-signals.pages.dev`).
- [.github/workflows/check-data-age.yml](.github/workflows/check-data-age.yml) (`check-season` job via `pipeline/check_age.py --season`): monitors freshness of `s2s`, `seasonal`, and `signals`.

### Additional Data Sources & Licenses (*The Season, Probably*)
- **NOAA GEFS v12 35-day, GEFSv12 Reforecast, GFS 1° Analysis, CFSv2, CPC NMME & GHCN-CAMS, CPC ENSO/AO/NAO/AAO/PNA indices, CPC official outlooks, CPC Global Soil Moisture, NOAA OISST v2.1, NOAA IMS 24 km Snow, and NOAA PSL ROMI (MJO):** U.S. Government Public Domain.
- **Copernicus C3S Seasonal Multi-System** (when `CDS_API_KEY` is configured): contains modified Copernicus Climate Change Service information ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) and non-European C3S multi-system contributions (ECMWF, UKMO, Météo-France, DWD, CMCC, NCEP, JMA, ECCC, BoM); originating centres assume no liability and do not guarantee continuity of service.
- **NSIDC Sea Ice Index v4.0:** Fetterer, F., K. Knowles, W. N. Meier, M. Savoie, and A. K. Windnagel. 2025. *Sea Ice Index, Version 4*. Boulder, Colorado USA. NSIDC: National Snow and Ice Data Center.
- **US Drought Monitor:** produced jointly by NDMC, USDA, and NOAA (public data).

## 5. The Climate, Probably — Decades Ahead (Sister PWA)

<img src="climate/public/icon.svg" alt="The Climate, Probably" width="64" height="64">

A third PWA in this repository (`climate/`, deployed to `https://the-climate-probably.pages.dev`) completing the time trilogy for **decades ahead (1950–2100)**: $0/month on Cloudflare Pages, 1° global quantized `.i16.gz` CMIP6 grids across **SSP2-4.5** (Middle Road) and **SSP5-8.5** (High Emissions) for the **2030s, 2050s, 2070s, and 2090s**, **Climate Analog Cities** (matching any place's projected future climate to a present-day city, with an optional map arc), **1950–2100 Warming Trajectory & Global Warming Stripes**, extreme threshold shifts (hot days ≥35 °C, frost nights ≤0 °C, dry days, precipitation %), 9 languages, shareable URL hashes, and Saved Places import/export compatible with *The Weather, Probably* and *The Season, Probably*.

```bash
python3 pipeline/ingest_climate.py --synthetic-out ./data   # fast local preview grids (~528 KB)
npm run dev:climate                                         # http://localhost:5175
npm run build:climate                                       # builds dist-climate/
```

### Pipelines & Workflows
- [.github/workflows/deploy-climate.yml](.github/workflows/deploy-climate.yml): builds and deploys `dist-climate/` to `the-climate-probably.pages.dev`.
- [pipeline/ingest_climate.py](pipeline/ingest_climate.py) & [.github/workflows/build-climate-projections.yml](.github/workflows/build-climate-projections.yml): builds 1° multi-model CMIP6 projection grids from **NASA NEX-GDDP-CMIP6** (public domain on AWS Open Data, unsigned S3 access) and deploys them to `theclimateprobably-data.pages.dev`.

### Additional Data Sources & Licenses (*The Climate, Probably*)
- **NASA NEX-GDDP-CMIP6:** NASA Earth Exchange Global Daily Downscaled Projections (U.S. Government Public Domain, hosted on AWS Open Data).
- **Observed Global Temperature Anomaly (1950–2025):** NASA GISTEMP v4 / NOAA NCEI GlobalTemp (U.S. Government Public Domain).

## 6. Full *Probably* Suite & Hub Index

This repository hosts the unified **Probably Hub** (`hub/`, `https://probably-apps.pages.dev`) and five additional Earth-system and planning PWAs built with the same glassmorphic MapLibre + WebGL2 UI/UX and shared Saved Places:

| App | Folder | Local Dev | Production URL |
|---|---|---|---|
| **Probably Hub (All Apps)** | `hub/` | `npm run dev:hub` (`:5170`) | `https://probably-apps.pages.dev` |
| **The Sky, Probably** *(Aurora & Stargazing)* | `sky/` | `npm run dev:sky` (`:5176`) | `https://the-sky-probably.pages.dev` |
| **The Ocean, Probably** *(Currents & Surf)* | `ocean/` | `npm run dev:ocean` (`:5177`) | `https://the-ocean-probably.pages.dev` |
| **The Air, Probably** *(AQI, Smoke & Fires)* | `air/` | `npm run dev:air` (`:5178`) | `https://the-air-probably.pages.dev` |
| **The Ground, Probably** *(Quakes, Volcanoes & Floods)* | `ground/` | `npm run dev:ground` (`:5179`) | `https://the-ground-probably.pages.dev` |
| **The Trip, Probably** *(Route Weather Planner)* | `trip/` | `npm run dev:trip` (`:5180`) | `https://the-trip-probably.pages.dev` |
