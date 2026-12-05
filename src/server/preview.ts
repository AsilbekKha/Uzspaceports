import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PNG } from "pngjs";
import type { DatasetInfo, Grid, Ring } from "../shared/model.js";
import { readRaster, sources } from "./dataset.js";
import { decodeGeometry, openReadOnly } from "./geopackage.js";

const previewWidth = 1500;
function previewImage(grid: Grid) {
  return new PNG({ width: previewWidth, height: Math.round(grid.height * previewWidth / grid.width) });
}

function renderRgb(values: Uint16Array, grid: Grid) {
  const png = previewImage(grid);
  const lut = Uint8Array.from({ length: 65536 }, (_, value) =>
    Math.round(255 * Math.min(1, Math.max(0, (value - 180) / 3140)) ** 0.88));
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const row = Math.floor((y + 0.5) * grid.height / png.height);
    const col = Math.floor((x + 0.5) * grid.width / png.width);
    const offset = (row * grid.width + col) * 6, dst = (y * png.width + x) * 4;
    const present = values[offset] !== 65535;
    png.data[dst] = present ? lut[values[offset + 2]] : 238;
    png.data[dst + 1] = present ? lut[values[offset + 1]] : 241;
    png.data[dst + 2] = present ? lut[values[offset]] : 248;
    png.data[dst + 3] = 255;
  }
  return PNG.sync.write(png, { colorType: 2 });
}

function paintLines(png: PNG, grid: Grid, lines: Ring[], color: [number, number, number, number]) {
  function paint(x: number, y: number) {
    if (x >= 0 && x < png.width && y >= 0 && y < png.height) {
      const i = (y * png.width + x) * 4;
      png.data[i] = color[0]; png.data[i + 1] = color[1]; png.data[i + 2] = color[2]; png.data[i + 3] = color[3];
    }
  }
  const sx = png.width / (grid.width * grid.pixel), sy = png.height / (grid.height * grid.pixel);
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const ax = Math.round((line[i - 1][0] - grid.west) * sx), ay = Math.round((grid.north - line[i - 1][1]) * sy);
    const bx = Math.round((line[i][0] - grid.west) * sx), by = Math.round((grid.north - line[i][1]) * sy);
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
    for (let p = 0; p <= steps; p++) paint(Math.round(ax + (bx - ax) * p / steps), Math.round(ay + (by - ay) * p / steps));
  }
}

function renderContext(dataset: DatasetInfo, kind: "roads" | "buildings") {
  const png = previewImage(dataset.grid);
  const db = openReadOnly(join(dataset.path, sources[kind]));
  try {
    const query = kind === "roads"
      ? "SELECT geom FROM osm_roads WHERE is_drivable = 1"
      : "SELECT geom FROM osm_buildings";
    for (const row of db.prepare(query).iterate()) {
      if (!(row.geom instanceof Uint8Array)) continue;
      const shape = decodeGeometry(row.geom);
      if (shape.type === "lines") paintLines(png, dataset.grid, shape.lines, [235, 241, 249, 135]);
      if (shape.type === "polygons") paintLines(png, dataset.grid, shape.polygons.flat(), [218, 202, 250, 120]);
    }
    return PNG.sync.write(png);
  } finally {
    db.close();
  }
}

export async function buildPreview(dataset: DatasetInfo, target: string) {
  await mkdir(target, { recursive: true });
  for (const source of ["before", "after"] as const) {
    const values = await readRaster(join(dataset.path, sources[source]), 6, dataset.grid);
    await writeFile(join(target, source + ".png"), renderRgb(values, dataset.grid));
  }
  for (const kind of ["roads", "buildings"] as const) await writeFile(join(target, kind + ".png"), renderContext(dataset, kind));
  await writeFile(join(target, "dataset-key.txt"), dataset.key, "utf8");
}
