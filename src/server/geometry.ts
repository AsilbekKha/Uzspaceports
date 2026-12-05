import proj4 from "proj4";
import type { Bounds, MultiPolygon, Position, Ring } from "../shared/model.js";

const toWgs84 = proj4("+proj=utm +zone=42 +datum=WGS84 +units=m +no_defs", "EPSG:4326");
export function lonLat(point: Position): Position {
  const [lon, lat] = toWgs84.forward(point);
  return [lon, lat];
}

export function boundsOf(polygons: MultiPolygon): Bounds {
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (const polygon of polygons) for (const ring of polygon) for (const [x, y] of ring) {
    left = Math.min(left, x);
    bottom = Math.min(bottom, y);
    right = Math.max(right, x);
    top = Math.max(top, y);
  }
  return [left, bottom, right, top];
}

function ringArea(ring: Ring) {
  const [ox, oy] = ring[0];
  let twiceArea = 0;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    twiceArea += (ax - ox) * (by - oy) - (bx - ox) * (ay - oy);
  }
  return Math.abs(twiceArea) / 2;
}

export function areaOf(polygons: MultiPolygon): number {
  return polygons.reduce((sum, [exterior, ...holes]) =>
    sum + ringArea(exterior) - holes.reduce((area, hole) => area + ringArea(hole), 0), 0);
}

function ringContains([x, y]: Position, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function contains(point: Position, geometry: MultiPolygon): boolean {
  return geometry.some(([outer, ...holes]) => ringContains(point, outer) && !holes.some(hole => ringContains(point, hole)));
}

export function withinDistance(point: Position, geometry: MultiPolygon, meters: number): boolean {
  if (contains(point, geometry)) return true;
  const [x, y] = point;
  for (const polygon of geometry) for (const ring of polygon) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1];
      const [bx, by] = ring[i];
      const dx = bx - ax, dy = by - ay;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
      if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= meters ** 2) return true;
    }
  }
  return false;
}
