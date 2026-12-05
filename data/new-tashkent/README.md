# Uzspace Hackathon Challenge 2: New Tashkent Monitoring Local Data Pack

## 1. Pilot Area Overview

- **Pilot Area:** Eastern Perimeter of Tashkent ("New Tashkent" / Yangi Toshkent, Yukorichirchik & Urtachirchik districts, Uzbekistan)
- **WGS 84 Bbox:** `69.34E to 69.62E, 41.16N to 41.36N`
- **Projected CRS:** `EPSG:32642` (WGS 84 / UTM Zone 42N)
- **Aligned Raster Grid:** `2359 x 2234` pixels at `10.0 m x 10.0 m` resolution (`xmin=528430.0, ymin=4556570.0, xmax=552020.0, ymax=4578910.0`)
- **Total Data Size (excluding README):** `114.07 MB`

## 2. File Inventory

| Relative Path | Size |
|---|---|
| `01_aoi/pilot_boundary.geojson` | 0.00 MB |
| `01_aoi/pilot_boundary.gpkg` | 0.09 MB |
| `02_sentinel2/s2_20230817_10m_6band.tif` | 43.81 MB |
| `02_sentinel2/s2_20230817_scl.tif` | 0.18 MB |
| `02_sentinel2/s2_20250816_10m_6band.tif` | 43.69 MB |
| `02_sentinel2/s2_20250816_scl.tif` | 0.16 MB |
| `03_context/osm_buildings.gpkg` | 22.06 MB |
| `03_context/osm_roads.gpkg` | 3.86 MB |
| `04_validation/dev_examples.gpkg` | 0.09 MB |
| `04_validation/validation_points.csv` | 0.01 MB |
| `04_validation/validation_points.gpkg` | 0.10 MB |
| `05_templates/review_queue_template.csv` | 0.00 MB |
| `05_templates/summary_metrics_template.csv` | 0.00 MB |

## 3. Satellite & Contextual Data Provenance

### Copernicus Sentinel-2 Level-2A (Same-Season Summer Comparison)

Both 6-band GeoTIFF stacks are clipped and aligned to the exact `10 m` `EPSG:32642` grid (`B11` and `B12` bilinearly resampled from `20 m` to `10 m`). ESA Processing Baseline `>= 04.00` radiometric offset (`+1000`) has already been subtracted during pack generation so surface reflectance is directly `reflectance = DN / 10000.0` (valid `uint16` range `0` to `10000`, `NoData = 65535`).

- **Band Order (Bands 1 to 6):** `B02_Blue` (490 nm), `B03_Green` (560 nm), `B04_Red` (665 nm), `B08_NIR` (842 nm), `B11_SWIR1` (1610 nm), `B12_SWIR2` (2190 nm)
- **Period 1 Scene ID:** `S2B_MSIL2A_20230817T061639_R034_T42TWL_20241023T145543` (Relative Orbit `R034`, Tile `42TWL`, 100.0% cloud-free in AOI)
  - **Acquisition UTC:** `2023-08-17T06:16:39.024000Z`
  - **Files:** `02_sentinel2/s2_20230817_10m_6band.tif`, `02_sentinel2/s2_20230817_scl.tif` (`uint8` Scene Classification Layer, `NoData = 0`)
- **Period 2 Scene ID:** `S2B_MSIL2A_20250816T061629_R034_T42TWL_20250816T083133` (Relative Orbit `R034`, Tile `42TWL`, 100.0% cloud-free in AOI)
  - **Acquisition UTC:** `2025-08-16T06:16:29.024000Z`
  - **Files:** `02_sentinel2/s2_20250816_10m_6band.tif`, `02_sentinel2/s2_20250816_scl.tif` (`uint8` Scene Classification Layer, `NoData = 0`)

### Contextual Layers (`03_context/`, Context Only)

- **OpenStreetMap Roads (`03_context/osm_roads.gpkg`):** `14327` road features totaling `3416.62 km` (`1999.39 km` drivable) clipped in `EPSG:32642`.
- **OpenStreetMap Buildings (`03_context/osm_buildings.gpkg`):** `70455` mapped building polygons in `EPSG:32642`. **Important:** Peri-urban OSM building footprints are incomplete and undated; never treat "not in OSM" as evidence of new or unpermitted construction.

### Validation & Development Reference Sets (`04_validation/`)

- **Development Examples (`04_validation/dev_examples.gpkg`):** `8` labeled points (`construction_change`, `unchanged`, `uncertain`) for exploring method behavior.
- **Validation Points (`04_validation/validation_points.gpkg` & `.csv`):** `26` stratified, spatially separated candidate and control locations strictly for **self-diagnostic reporting**. Do not tune thresholds or parameters on the validation set.

## 4. Legal & Methodological Guardrails

1. **Labeling Rule ("requires review"):** Every flagged change alert must be labeled **`requires_review`**. Satellite imagery shows physical change only and cannot establish legal permission or illegality.
2. **Minimum Mapping Unit (MMU):** Filter candidate sites to at least `500-1,000 m2` (`5-10` contiguous `10 m` pixels) to suppress single-pixel co-registration jitter and shadow noise.
3. **What Counts as Supported Change:** Substantial construction-related changes at `10 m` scale include new buildings/warehouses, concrete foundations, paved yards/access roads, and major site grading/earthworks clearly tied to construction. Seasonal plowing, crop harvesting, and shadows are false positives.
4. **Optional Open Extensions:** Sentinel-1 SAR (e.g., via Copernicus Data Space) can help separate vertical structural double-bounce from bare agricultural soil.

## 5. Licenses & Attribution

- **Copernicus Sentinel-2:** Contains modified Copernicus Sentinel data [2023, 2025], processed via Microsoft Planetary Computer. Free and open under the Copernicus Data Policy.
- **OpenStreetMap Context Layers:** OpenStreetMap contributors, licensed under the Open Database License (ODbL).
