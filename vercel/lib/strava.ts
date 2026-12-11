// Портировано из StravaApi.kt. На Vercel функция без состояния между вызовами —
// кэш-файла нет, поэтому access_token просто обновляем через refresh_token на каждый вызов
// (лишний HTTP-запрос, но find_popular_segments всё равно не работает — Strava закрыла
// /segments/explore для обычного тира с 1 сентября 2026, см. README).

export interface StravaSegment {
  id: number;
  name: string;
  climbCategory: number;
  avgGrade: number;
  elevDifference: number;
  distance: number;
  startLatLng: [number, number] | null;
  endLatLng: [number, number] | null;
}

interface StravaTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

interface StravaExploreResponse {
  segments?: Array<{
    id: number;
    name: string;
    climb_category?: number;
    avg_grade?: number;
    elev_difference?: number;
    distance?: number;
    start_latlng?: number[];
    end_latlng?: number[];
  }>;
}

export function climbCategoryName(category: number): string {
  switch (category) {
    case 1: return 'Cat 4';
    case 2: return 'Cat 3';
    case 3: return 'Cat 2';
    case 4: return 'Cat 1';
    case 5: return 'HC';
    default: return 'NC';
  }
}

export interface StravaCreds {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
}

export function isStravaConfigured(creds: StravaCreds): boolean {
  return Boolean(creds.clientId && creds.clientSecret && creds.refreshToken);
}

async function refreshAccessToken(creds: StravaCreds): Promise<string> {
  const response = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.clientId!,
      client_secret: creds.clientSecret!,
      grant_type: 'refresh_token',
      refresh_token: creds.refreshToken!,
    }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Strava token refresh ${response.status}: ${text.slice(0, 300)}`);
  }
  const tokens = (await response.json()) as StravaTokenResponse;
  return tokens.access_token;
}

export async function exploreSegments(
  creds: StravaCreds,
  lat: number,
  lon: number,
  radiusKm: number,
  activityType: string,
): Promise<StravaSegment[]> {
  const token = await refreshAccessToken(creds);
  const bounds = segmentBounds(lat, lon, radiusKm);

  const url = new URL('https://www.strava.com/api/v3/segments/explore');
  url.searchParams.set('bounds', bounds);
  url.searchParams.set('activity_type', activityType);

  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) {
    throw new Error(
      'Strava 401 — скорее всего, этот эндпоинт требует Extended Access ' +
        '(Strava задеприцировала /segments/explore для обычного тира с 1 сентября 2026). ' +
        'Прямой запрос сегмента по id (/segments/{id}) при этом продолжает работать.',
    );
  }
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Strava ${response.status}: ${text.slice(0, 300)}`);
  }

  const data = (await response.json()) as StravaExploreResponse;
  return (data.segments ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    climbCategory: s.climb_category ?? 0,
    avgGrade: s.avg_grade ?? 0,
    elevDifference: s.elev_difference ?? 0,
    distance: s.distance ?? 0,
    startLatLng: s.start_latlng?.length === 2 ? [s.start_latlng[0], s.start_latlng[1]] : null,
    endLatLng: s.end_latlng?.length === 2 ? [s.end_latlng[0], s.end_latlng[1]] : null,
  }));
}

/** Прямоугольник вокруг точки в формате Strava: sw_lat,sw_lng,ne_lat,ne_lng. */
function segmentBounds(lat: number, lon: number, radiusKm: number): string {
  const dLat = radiusKm / 111.0;
  const dLon = radiusKm / (111.0 * Math.max(Math.cos((lat * Math.PI) / 180), 0.1));
  return [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((v) => v.toFixed(6)).join(',');
}
