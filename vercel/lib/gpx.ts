// Портировано из src/main/kotlin/routemcp/Gpx.kt — тот же алгоритм, та же логика.

export interface TrackPoint {
  lat: number;
  lon: number;
  ele?: number;
}

/**
 * Упрощение трека алгоритмом Дугласа–Пекера.
 * BRouter отдаёт точку каждые 10–30 м, на длинном маршруте это тысячи точек —
 * для часов столько не нужно. Подбираем epsilon, пока точек не станет <= maxPoints.
 */
export function simplify(points: TrackPoint[], maxPoints: number): TrackPoint[] {
  if (points.length <= maxPoints) return points;
  let epsilon = 3.0; // метры
  let result = douglasPeucker(points, epsilon);
  while (result.length > maxPoints) {
    epsilon *= 1.5;
    result = douglasPeucker(points, epsilon);
  }
  return result;
}

function douglasPeucker(points: TrackPoint[], epsilon: number): TrackPoint[] {
  const lat0 = (points[0].lat * Math.PI) / 180;
  const xs = points.map((p) => p.lon * 111_320.0 * Math.cos(lat0));
  const ys = points.map((p) => p.lat * 110_540.0);

  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;

  // Итеративно через стек — на длинных треках рекурсия может упасть
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const d = perpendicularDistance(xs[i], ys[i], xs[start], ys[start], xs[end], ys[end]);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > epsilon) {
      keep[index] = true;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function perpendicularDistance(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len === 0) return Math.sqrt((px - ax) ** 2 + (py - ay) ** 2);
  return Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
}

/** Собираем GPX 1.1 руками — формат простой, библиотека не нужна. */
export function toGpx(name: string, points: TrackPoint[]): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<gpx version="1.1" creator="route-mcp" xmlns="http://www.topografix.com/GPX/1/1">');
  lines.push(`<trk><name>${escapeXml(name)}</name><trkseg>`);
  for (const p of points) {
    const lat = p.lat.toFixed(6);
    const lon = p.lon.toFixed(6);
    if (p.ele !== undefined) {
      lines.push(`<trkpt lat="${lat}" lon="${lon}"><ele>${Math.round(p.ele)}</ele></trkpt>`);
    } else {
      lines.push(`<trkpt lat="${lat}" lon="${lon}"/>`);
    }
  }
  lines.push('</trkseg></trk>');
  lines.push('</gpx>');
  return lines.join('\n');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatDuration(seconds: number): string {
  const total = Math.trunc(seconds);
  const h = Math.trunc(total / 3600);
  const m = Math.trunc((total % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}`;
}

export function fmt(value: number): string {
  return value.toFixed(1);
}
