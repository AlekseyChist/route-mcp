import { z } from 'zod';

const coordinates = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
const routePreset = z.object({
  description: z.string().default(''),
  profile: z.string().default('fastbike'),
  waypoints: z.array(coordinates).min(2),
  avoid: z.array(coordinates.extend({ radius_m: z.number().positive() })).default([]),
});
const presetsFile = z.object({ routes: z.record(z.string(), routePreset) });
export type RoutePreset = z.infer<typeof routePreset>;

let cached: Record<string, RoutePreset> | undefined;

export function listPresets(): Record<string, RoutePreset> {
  if (cached) return cached;
  const raw = process.env.ROUTE_PRESETS_JSON;
  if (!raw) return (cached = {});
  try {
    return (cached = presetsFile.parse(JSON.parse(raw)).routes);
  } catch {
    console.error('Invalid ROUTE_PRESETS_JSON; no saved routes loaded.');
    return (cached = {});
  }
}

export function getPreset(name: string): RoutePreset | undefined {
  const routes = listPresets();
  return Object.prototype.hasOwnProperty.call(routes, name) ? routes[name] : undefined;
}
