import { createMcpHandler } from 'mcp-handler';
import { z } from 'zod';
import { routeViaBrouter, type RouteResult } from '@/lib/brouter';
import { geocodeSearch } from '@/lib/geocode';
import { simplify, toGpx, formatDuration, fmt, type TrackPoint } from '@/lib/gpx';
import { listPresets, getPreset } from '@/lib/presets';
import { exploreSegments, isStravaConfigured, climbCategoryName, type StravaCreds } from '@/lib/strava';

const BROUTER_URL = process.env.BROUTER_URL ?? 'https://brouter.de';

const stravaCreds: StravaCreds = {
  clientId: process.env.STRAVA_CLIENT_ID,
  clientSecret: process.env.STRAVA_CLIENT_SECRET,
  refreshToken: process.env.STRAVA_REFRESH_TOKEN,
};

const WaypointSchema = z.object({ lat: z.number(), lon: z.number() });
const AvoidSchema = z.object({ lat: z.number(), lon: z.number(), radius_m: z.number().default(300) });

/** Общий хвост plan_route и plan_saved_route: прогнать через BRouter, собрать текст+GPX. */
async function buildRouteResult(
  waypoints: [number, number][],
  avoid: [number, number, number][],
  profile: string,
  alternative: number,
  name: string,
  maxPoints: number,
) {
  let route: RouteResult;
  try {
    route = await routeViaBrouter(waypoints, profile, alternative, avoid, BROUTER_URL);
  } catch (e) {
    return errorResult(`Routing failed: ${(e as Error).message}`);
  }

  const simplified = simplify(route.points, maxPoints);
  const elevations = route.points.map((p) => p.ele).filter((e): e is number => e !== undefined);

  const lines = [
    `Route: ${name} (profile ${profile}, alternative ${alternative})`,
    `Distance: ${fmt(route.distanceMeters / 1000)} km`,
    `Elevation gain: ${Math.round(route.ascentMeters)} m`,
  ];
  if (elevations.length > 0) {
    lines.push(`Elevation min/max: ${Math.round(Math.min(...elevations))} / ${Math.round(Math.max(...elevations))} m`);
  }
  lines.push(`BRouter time estimate: ${formatDuration(route.timeSeconds)}`);
  lines.push(`Points: ${route.points.length} full → ${simplified.length} in GPX below`);
  lines.push('(running on Vercel: nothing is saved server-side, this GPX is the only copy — save it yourself)');

  return {
    content: [
      { type: 'text' as const, text: lines.join('\n') },
      { type: 'text' as const, text: toGpx(name, simplified) },
    ],
  };
}

function errorResult(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

const handler = createMcpHandler((server) => {
  server.registerTool(
    'geocode',
    {
      description:
        "Find coordinates of a place by name using OpenStreetMap Nominatim. " +
        "Use it to turn place names (towns, peaks, cafes) into lat/lon before plan_route.",
      inputSchema: z.object({
        query: z.string().describe("Place name, e.g. 'Avala, Serbia' or 'Kafana Kod Dragana, Ripanj'"),
        limit: z.number().int().min(1).max(10).default(5).describe('Max results, default 5'),
      }),
    },
    async ({ query, limit }) => {
      try {
        const places = await geocodeSearch(query, limit);
        if (places.length === 0) return { content: [{ type: 'text', text: `Nothing found for '${query}'` }] };
        const text = places.map((p) => `${p.lat}, ${p.lon} — ${p.displayName} (${p.type ?? '?'})`).join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (e) {
        return errorResult(`Geocoding failed: ${(e as Error).message}`);
      }
    },
  );

  server.registerTool(
    'plan_route',
    {
      description: `Build a road-following route through waypoints with BRouter (OpenStreetMap).
Returns distance, elevation gain, estimated time and a simplified GPX 1.1 track
that can be passed as-is to COROS uploadRouteFile.
Profiles: fastbike (road bike, default), fastbike-lowtraffic (road, avoids busy roads),
trekking (mixed surfaces, touring), safety (bike paths, quiet roads), shortest,
hiking-mountain (on foot). For a loop, make the last waypoint equal to the first.
Use 'avoid' to steer around a specific street or area — each entry is a circle the route won't enter.`,
      inputSchema: z.object({
        waypoints: z.array(WaypointSchema).min(2).describe('Ordered points the route must pass through'),
        avoid: z.array(AvoidSchema).default([]).describe('Circles the route must not enter, e.g. a street to skip'),
        profile: z.string().default('fastbike').describe('BRouter profile, default fastbike'),
        alternative: z.number().int().min(0).max(3).default(0).describe('Alternative route index 0-3, default 0'),
        name: z.string().default('route').describe('Route name (GPX track name)'),
        max_points: z.number().int().min(50).max(3000).default(350).describe('Max points in the returned GPX, default 350'),
      }),
    },
    async ({ waypoints, avoid, profile, alternative, name, max_points }) => {
      if (waypoints.length < 2) return errorResult('Need at least 2 waypoints');
      return buildRouteResult(
        waypoints.map((w) => [w.lat, w.lon]),
        avoid.map((a) => [a.lat, a.lon, a.radius_m]),
        profile,
        alternative,
        name,
        max_points,
      );
    },
  );

  server.registerTool(
    'plan_saved_route',
    {
      description:
        'Build a route from a saved preset (waypoints+avoid zones already tuned by hand) — ' +
        'see list_saved_routes for names. Same output as plan_route: distance, elevation, GPX for COROS.',
      inputSchema: z.object({
        name: z.string().describe('Preset name'),
        max_points: z.number().int().min(50).max(3000).default(350).describe('Max points in the returned GPX, default 350'),
      }),
    },
    async ({ name, max_points }) => {
      const preset = getPreset(name);
      if (!preset) return errorResult(`No saved route named '${name}'. Call list_saved_routes to see what's available.`);
      return buildRouteResult(
        preset.waypoints.map((w) => [w.lat, w.lon]),
        preset.avoid.map((a) => [a.lat, a.lon, a.radius_m]),
        preset.profile,
        0,
        name,
        max_points,
      );
    },
  );

  server.registerTool(
    'list_saved_routes',
    { description: 'List saved route presets (name + description) that plan_saved_route can build.', inputSchema: z.object({}) },
    async () => {
      const routes = listPresets();
      const names = Object.keys(routes);
      if (names.length === 0) return { content: [{ type: 'text', text: 'No saved routes.' }] };
      const text = names.map((n) => `${n}: ${routes[n].description}`).join('\n\n');
      return { content: [{ type: 'text', text }] };
    },
  );

  // Не регистрируем вообще, если Strava не настроена — иначе тул висит в списке и всегда
  // падает с одной и той же ошибкой при вызове, только мусорит в tools/list.
  if (isStravaConfigured(stravaCreds)) {
    server.registerTool(
      'find_popular_segments',
      {
        description: `Find the most popular Strava segments near a point (Strava's own Segments Explore
ranking — not the heatmap, which Strava does not expose to third-party apps).
Currently broken: Strava deprecated this endpoint for apps without Extended Access
approval as of September 2026. Kept in case that changes — see README.
activity_type: riding (default) or running.`,
        inputSchema: z.object({
          lat: z.number().describe('Center latitude'),
          lon: z.number().describe('Center longitude'),
          radius_km: z.number().min(0.5).max(25).default(5).describe('Search radius around the point in km, default 5 (max 25)'),
          activity_type: z.string().default('riding').describe('riding (default) or running'),
          limit: z.number().int().min(1).max(20).default(10).describe('Max segments to return, default 10'),
        }),
      },
      async ({ lat, lon, radius_km, activity_type, limit }) => {
        try {
          const segments = await exploreSegments(stravaCreds, lat, lon, radius_km, activity_type);
          if (segments.length === 0) return { content: [{ type: 'text', text: `No segments found within ${fmt(radius_km)} km` }] };
          const text = segments
            .slice(0, limit)
            .map((s) => {
              const start = s.startLatLng ? `${s.startLatLng[0]}, ${s.startLatLng[1]}` : '?';
              const end = s.endLatLng ? `${s.endLatLng[0]}, ${s.endLatLng[1]}` : '?';
              return (
                `${s.name} (${climbCategoryName(s.climbCategory)})\n` +
                `  ${fmt(s.distance / 1000)} km, avg grade ${fmt(s.avgGrade)}%, elevation +${Math.round(s.elevDifference)} m\n` +
                `  start: ${start} → end: ${end}`
              );
            })
            .join('\n\n');
          return { content: [{ type: 'text', text }] };
        } catch (e) {
          return errorResult(`Strava segments failed: ${(e as Error).message}`);
        }
      },
    );
  }
});

/** Секрет прямо в пути — простая защита без полноценного OAuth-сервера для личного инструмента. */
async function withSecretCheck(
  req: Request,
  ctx: { params: Promise<{ secret: string }> },
  inner: (req: Request) => Promise<Response>,
): Promise<Response> {
  const { secret } = await ctx.params;
  const expected = process.env.MCP_SECRET;
  if (!expected || secret !== expected) {
    return new Response(null, { status: 404 });
  }
  return inner(req);
}

export async function GET(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  return withSecretCheck(req, ctx, (r) => handler(r));
}
export async function POST(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  return withSecretCheck(req, ctx, (r) => handler(r));
}
