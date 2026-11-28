export type Weather = {
  tempC: number;
  highC: number;
  lowC: number;
  precipitationMm: number;
  windKmh: number;
  sunrise: string;
  sunset: string;
  condition: string;
  place: string;
};

const CODES: Record<number, string> = {
  0: "clear",
  1: "mostly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "fog",
  51: "drizzle",
  53: "drizzle",
  55: "drizzle",
  56: "freezing drizzle",
  57: "freezing drizzle",
  61: "rain",
  63: "rain",
  65: "heavy rain",
  66: "freezing rain",
  67: "freezing rain",
  71: "snow",
  73: "snow",
  75: "heavy snow",
  77: "snow grains",
  80: "showers",
  81: "showers",
  82: "heavy showers",
  85: "snow showers",
  86: "snow showers",
  95: "thunderstorm",
  96: "thunderstorm",
  99: "thunderstorm",
};

const PLACE = process.env.WEATHER_PLACE ?? "Chennai";
const LAT = process.env.WEATHER_LAT ?? "13.08";
const LON = process.env.WEATHER_LON ?? "80.27";

function clockTime(iso: string | undefined): string {
  if (!iso) return "--:--";
  const t = iso.slice(11, 16);
  const h = Number(t.slice(0, 2));
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${t.slice(3)} ${suffix}`;
}

/**
 * Current conditions for the header card. No key, no account — Open-Meteo.
 * Returns null on any failure so the dashboard still renders.
 */
export async function getWeather(): Promise<Weather | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    `&current=temperature_2m,precipitation,wind_speed_10m,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset` +
    `&forecast_days=1&timezone=auto`;

  try {
    const res = await fetch(url, {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_sum?: number[];
        sunrise?: string[];
        sunset?: string[];
      };
    };

    if (!data.current || !data.daily) return null;

    return {
      tempC: Math.round(data.current.temperature_2m ?? 0),
      highC: Math.round(data.daily.temperature_2m_max?.[0] ?? 0),
      lowC: Math.round(data.daily.temperature_2m_min?.[0] ?? 0),
      precipitationMm: Math.round((data.daily.precipitation_sum?.[0] ?? 0) * 100) / 100,
      windKmh: Math.round(data.current.wind_speed_10m ?? 0),
      sunrise: clockTime(data.daily.sunrise?.[0]),
      sunset: clockTime(data.daily.sunset?.[0]),
      condition: CODES[data.current.weather_code ?? -1] ?? "—",
      place: PLACE,
    };
  } catch {
    return null;
  }
}
