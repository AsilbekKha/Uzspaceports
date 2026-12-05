import { randomUUID } from "node:crypto";
import { join } from "node:path";
import clipping from "polygon-clipping";
import { matchDistance, minimumArea, type Candidate, type DatasetInfo, type Grid, type MultiPolygon,
  type Position, type Reference, type Run, type Step, type Validation } from "../shared/model.js";
import { areaOf, boundsOf, contains, lonLat, withinDistance } from "./geometry.js";
import { readRaster, readReferences, sources } from "./dataset.js";

function ratio(left: number, right: number) {
  return (left - right) / (left + right || 1);
}

function quality(value: number) {
  return value === 4 || value === 5 || value === 7;
}

function brightness(data: Uint16Array, i: number) {
  return (data[i] + data[i + 1] + data[i + 2] + data[i + 4]) / 40000;
}

function world(grid: Grid, column: number, row: number): Position {
  return [grid.west + column * grid.pixel, grid.north - row * grid.pixel];
}

function signals(a: Uint16Array, b: Uint16Array, qa: Uint8Array, qb: Uint8Array, dataset: DatasetInfo) {
  const grid = dataset.grid;
  const size = grid.width * grid.height;
  const strength = new Float32Array(size);
  const levels = new Uint8Array(size);
  const mask = new Uint8Array(size);

  for (let p = 0; p < size; p++) {
    if (!quality(qa[p]) || !quality(qb[p])) continue;
    const i = p * 6;
    if (a[i] === 65535 || b[i] === 65535 || a[i + 3] === 65535 || b[i + 3] === 65535 ||
        a[i + 4] === 65535 || b[i + 4] === 65535) continue;
    const oldVegetation = ratio(a[i + 3], a[i + 2]);
    const vegetation = ratio(b[i + 3], b[i + 2]);
    const vegetationLoss = oldVegetation - vegetation;
    const swirShift = Math.abs(ratio(b[i + 4], b[i + 3]) - ratio(a[i + 4], a[i + 3]));
    const bright = brightness(b, i);
    const brightening = bright - brightness(a, i);

    // Thresholds are derived from the eight development windows only.
    // A previously exposed surface can change without losing additional vegetation.
    const clearing = vegetation <= 0.56 && vegetationLoss >= 0.18 && brightening >= 0.021 && swirShift >= 0.064;
    const hardSurface = vegetation <= 0.265 && bright >= 0.167 && brightening >= 0.015 && swirShift >= 0.083;
    const weak = vegetation <= 0.58 && brightening >= 0.011 &&
      (vegetationLoss >= 0.13 && swirShift >= 0.045 ||
       vegetation <= 0.30 && bright >= 0.155 && swirShift >= 0.065);
    if (!clearing && !hardSurface && !weak) continue;
    const c = p % grid.width, r = (p - c) / grid.width;
    if (!contains(world(grid, c + 0.5, r + 0.5), dataset.boundary)) continue;
    levels[p] = clearing || hardSurface ? 2 : 1;
    strength[p] = Math.min(1.5, Math.max(0, vegetationLoss)) * 1.7 + swirShift * 1.8 + brightening * 4;
  }

  // Select local clusters supported by neighbouring strong pixels.
  for (let p = 0; p < size; p++) {
    if (!levels[p]) continue;
    const c = p % grid.width, r = (p - c) / grid.width;
    let support = 0;
    for (let row = Math.max(0, r - 1); row <= Math.min(grid.height - 1, r + 1); row++) {
      for (let col = Math.max(0, c - 1); col <= Math.min(grid.width - 1, c + 1); col++) {
        if (levels[row * grid.width + col] === 2) support++;
      }
    }
    mask[p] = support >= (levels[p] === 2 ? 4 : 6) ? 1 : 0;
  }
  return { mask, strength };
}

function componentGeometry(cells: Int32Array, grid: Grid, boundary: MultiPolygon): MultiPolygon {
  cells.sort();
  const rectangles: MultiPolygon = [];
  for (let i = 0; i < cells.length;) {
    const p = cells[i++];
    const row = Math.floor(p / grid.width), left = p % grid.width;
    let right = left + 1;
    while (right < grid.width && i < cells.length && cells[i] === row * grid.width + right) {
      right++;
      i++;
    }
    rectangles.push([[
      world(grid, left, row), world(grid, left, row + 1), world(grid, right, row + 1),
      world(grid, right, row), world(grid, left, row),
    ]]);
  }
  const parts: MultiPolygon[] = [];
  for (let start = 0; start < rectangles.length; start += 384) {
    const chunk = rectangles.slice(start, start + 384);
    parts.push(clipping.union(chunk[0], ...chunk.slice(1)) as MultiPolygon);
  }
  const united = parts.length === 1 ? parts[0] : clipping.union(parts[0], ...parts.slice(1)) as MultiPolygon;
  return clipping.intersection(united, boundary) as MultiPolygon;
}

function signed(number: number) {
  return (number >= 0 ? "+" : "−") + Math.abs(number).toFixed(3);
}

function detect(a: Uint16Array, b: Uint16Array, qa: Uint8Array, qb: Uint8Array, dataset: DatasetInfo, progress: (step: Step) => void): Candidate[] {
  const grid = dataset.grid;
  const { mask, strength } = signals(a, b, qa, qb, dataset);
  progress("Grouping candidate sites");
  const queue = new Int32Array(mask.length);
  const patches: { site: Candidate; score: number }[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    let tail = 0;
    let sumC = 0, sumR = 0, evidence = 0;
    let ndviChange = 0, ndbiChange = 0, brightnessChange = 0;
    const enqueue = (p: number) => {
      if (mask[p]) { mask[p] = 0; queue[tail++] = p; }
    };
    enqueue(start);
    for (let next = 0; next < tail; next++) {
      const p = queue[next], c = p % grid.width, r = (p - c) / grid.width, i = p * 6;
      sumC += c + 0.5;
      sumR += r + 0.5;
      evidence += strength[p];
      ndviChange += ratio(b[i + 3], b[i + 2]) - ratio(a[i + 3], a[i + 2]);
      ndbiChange += ratio(b[i + 4], b[i + 3]) - ratio(a[i + 4], a[i + 3]);
      brightnessChange += brightness(b, i) - brightness(a, i);
      for (let row = Math.max(0, r - 1); row <= Math.min(grid.height - 1, r + 1); row++) {
        for (let col = Math.max(0, c - 1); col <= Math.min(grid.width - 1, c + 1); col++) enqueue(row * grid.width + col);
      }
    }
    if (tail * grid.pixel ** 2 < minimumArea) continue;
    const cells = queue.subarray(0, tail);
    const polygons = componentGeometry(cells, grid, dataset.boundary);
    const areaM2 = areaOf(polygons);
    if (areaM2 + 0.00001 < minimumArea) continue;
    let best = Infinity;
    let projectedPoint = world(grid, sumC / tail, sumR / tail);
    if (!contains(projectedPoint, polygons)) {
      for (const p of cells) {
        const c = p % grid.width, r = (p - c) / grid.width;
        const distance = (c + 0.5 - sumC / tail) ** 2 + (r + 0.5 - sumR / tail) ** 2;
        const point = world(grid, c + 0.5, r + 0.5);
        if (distance < best && contains(point, polygons)) { best = distance; projectedPoint = point; }
      }
    }
    const vegetation = ndviChange / tail, swir = ndbiChange / tail, bright = brightnessChange / tail;
    const reason = vegetation <= -0.12
      ? "Vegetation loss and surface brightening across a connected cluster."
      : "Brighter surface with a measurable shortwave-infrared change.";
    const explanation = "Mean changes across the polygon: NDVI " + signed(vegetation) + ", NDBI " +
      signed(swir) + ", brightness " + signed(bright) + ". Inspect the imagery for surface changes.";
    const score = evidence / tail + Math.log10(Math.min(areaM2, 80000) / minimumArea) * 0.16;
    patches.push({ score, site: {
      id: "", rank: 0, status: "requires_review", areaM2: Math.round(areaM2 * 100) / 100,
      location: lonLat(projectedPoint), projectedPoint, polygons, bounds: boundsOf(polygons),
      priorityReason: reason, evidence: explanation,
    } });
  }
  return patches.sort((a, b) => b.score - a.score || b.site.areaM2 - a.site.areaM2)
    .map(({site}, i) => ({ ...site, rank: i + 1, id: "CHG-" + String(i + 1).padStart(3, "0") }));
}

function checkReference(reference: Reference, sites: Candidate[]): Validation {
  const [x, y] = reference.position;
  const match = sites.find(site => {
    const [left, bottom, right, top] = site.bounds;
    return x >= left - matchDistance && x <= right + matchDistance &&
      y >= bottom - matchDistance && y <= top + matchDistance && withinDistance(reference.position, site.polygons, matchDistance);
  });
  const flagged = Boolean(match);
  const category = reference.label === "uncertain" ? "Uncertain case"
    : reference.label === "construction_change" ? (flagged ? "Supported detection" : "Missed change")
    : flagged ? "False positive" : "Correctly unchanged";
  return { ...reference, flagged, siteId: match?.id ?? null, category };
}

export async function analyze(dataset: DatasetInfo, progress: (step: Step) => void, split: "validation" | "development" = "validation"): Promise<Run> {
  progress("Reading local dataset");
  const grid = dataset.grid;
  const [a, b, qa, qb] = await Promise.all([
    readRaster(join(dataset.path, sources.before), 6, grid),
    readRaster(join(dataset.path, sources.after), 6, grid),
    readRaster(join(dataset.path, sources.beforeScl), 1, grid),
    readRaster(join(dataset.path, sources.afterScl), 1, grid),
  ]);
  progress("Comparing images");
  const sites = detect(a, b, qa, qb, dataset, progress);
  progress("Checking reference points");
  const validation = readReferences(dataset.path, split).map(point => checkReference(point, sites));
  progress("Saving results");
  return {
    id: randomUUID(), datasetKey: dataset.key, createdAt: new Date().toISOString(),
    sites, validation, minimumAreaM2: minimumArea,
    areaM2: Math.round(sites.reduce((sum, site) => sum + site.areaM2, 0) * 100) / 100,
  };
}
