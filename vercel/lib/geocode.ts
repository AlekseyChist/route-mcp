// Портировано из Geocoder.kt. Правила Nominatim: не чаще 1 запроса в секунду и обязательный User-Agent.

export interface Place {
  lat: string;
  lon: string;
  displayName: string;
  type?: string;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  type?: string;
}

export async function geocodeSearch(query: string, limit = 5): Promise<Place[]> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('accept-language', 'ru,sr-Latn,en');

  const response = await fetch(url, {
    headers: { 'User-Agent': 'route-mcp/0.1 (personal cycling route planner)' },
  });
  if (!response.ok) {
    throw new Error(`Nominatim ${response.status}`);
  }
  const results = (await response.json()) as NominatimResult[];
  return results.map((r) => ({ lat: r.lat, lon: r.lon, displayName: r.display_name, type: r.type }));
}
