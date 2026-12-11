// В отличие от Kotlin-версии (где presets.json лежит на диске мака и правится без пересборки),
// здесь функция без сервера — presets.json зашит в деплой во время сборки. Чтобы добавить
// или поменять маршрут, правим этот файл, коммитим и пушим (Vercel задеплоит сам).
import presetsData from './presets.json';

export interface RoutePreset {
  description: string;
  profile: string;
  waypoints: { lat: number; lon: number }[];
  avoid: { lat: number; lon: number; radius_m: number }[];
}

interface PresetsFile {
  routes: Record<string, RoutePreset>;
}

const data = presetsData as PresetsFile;

export function listPresets(): Record<string, RoutePreset> {
  return data.routes;
}

export function getPreset(name: string): RoutePreset | undefined {
  return data.routes[name];
}
