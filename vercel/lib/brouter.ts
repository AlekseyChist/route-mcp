// Портировано из BRouterApi.kt.
import type { TrackPoint } from './gpx';

export interface RouteResult {
  points: TrackPoint[];
  distanceMeters: number;
  ascentMeters: number;
  timeSeconds: number;
}

interface BRouterFeature {
  properties: Record<string, string>;
  geometry: { coordinates: number[][] }; // [lon, lat, ele?]
}
interface BRouterResponse {
  features: BRouterFeature[];
}

export async function routeViaBrouter(
  waypoints: [number, number][], // [lat, lon]
  profile: string,
  alternative: number,
  avoid: [number, number, number][], // [lat, lon, radiusMeters]
  baseUrl: string,
): Promise<RouteResult> {
  const lonlats = waypoints.map(([lat, lon]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join('|');

  const url = new URL('/brouter', baseUrl);
  url.searchParams.set('lonlats', lonlats);
  url.searchParams.set('profile', profile);
  url.searchParams.set('alternativeidx', String(alternative));
  url.searchParams.set('format', 'geojson');
  if (avoid.length > 0) {
    const nogos = avoid.map(([lat, lon, r]) => `${lon.toFixed(6)},${lat.toFixed(6)},${Math.round(r)}`).join('|');
    url.searchParams.set('nogos', nogos);
  }

  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`BRouter ${response.status}: ${text.slice(0, 300)}`);
  }

  const data = (await response.json()) as BRouterResponse;
  const feature = data.features?.[0];
  if (!feature) throw new Error('BRouter вернул пустой ответ');

  const points: TrackPoint[] = feature.geometry.coordinates.map((c) => ({
    lat: c[1],
    lon: c[0],
    ele: c[2],
  }));

  const prop = (key: string) => {
    const v = feature.properties[key];
    return v !== undefined ? parseFloat(v) : 0;
  };

  return {
    points,
    distanceMeters: prop('track-length'),
    ascentMeters: prop('filtered ascend'),
    timeSeconds: prop('total-time'),
  };
}
