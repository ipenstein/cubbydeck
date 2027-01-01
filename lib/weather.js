/*
 * Weather from open-meteo.com (free for non-commercial use, no key, data under CC BY 4.0).
 * Requests are only made once the user searches for a place. They carry nothing but the
 * search text or the coordinates, rounded to about a kilometre.
 */
import { isFirefox } from './browser.js';
import { readCache, writeCache } from './vault.js';

/* Firefox wants users to agree before an extension sends a place anywhere. In Chrome choosing a place is enough. */
const CONSENT = { data_collection: ['locationInfo'] };
export const hasConsent = async () => !isFirefox || chrome.permissions.contains(CONSENT);
/** Has to be called right in a click. */
export const askConsent = async () => !isFirefox || chrome.permissions.request(CONSENT);

const FRESH = 30 * 60000; // ms before asking again
const USABLE = 3 * 3600000; // ms an old reading may still be shown when the service can't be reached

const lang = chrome.i18n.getUILanguage();
const unit = lang === 'en-US' ? 'fahrenheit' : 'celsius';
const rounded = (n) => Math.round(n * 100) / 100;

async function request(url, params) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
    signal: AbortSignal.timeout(10000), credentials: 'omit', referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Places matching a name: [{ name, lat, lon, detail }] */
export async function findPlaces(name) {
  const { results = [] } = await request('https://geocoding-api.open-meteo.com/v1/search', {
    name, count: 10, language: lang.split('-')[0], format: 'json',
  });
  return results.map((r) => ({
    name: r.name,
    lat: rounded(r.latitude),
    lon: rounded(r.longitude),
    detail: [...new Set([r.admin3, r.admin1, r.country])].filter((x) => x && x !== r.name).join(', '),
  }));
}

/** Icon and message key for a WMO weather code. */
export function describe(code, isDay) {
  if (code <= 1) return [isDay ? 'sun' : 'moon', code === 0 ? 'weatherClear' : 'weatherMostlyClear'];
  if (code === 2) return [isDay ? 'cloudSun' : 'cloud', 'weatherPartlyCloudy'];
  if (code === 3) return ['cloud', 'weatherOvercast'];
  if (code <= 48) return ['fog', 'weatherFog'];
  if (code <= 57) return ['rain', 'weatherDrizzle'];
  if (code <= 67) return ['rain', 'weatherRain'];
  if (code <= 77) return ['snow', 'weatherSnow'];
  if (code <= 82) return ['rain', 'weatherShowers'];
  if (code <= 86) return ['snow', 'weatherSnowShowers'];
  return ['storm', 'weatherThunderstorm'];
}

/**
 * Current weather, or null if there is none. Readings are kept in "weather" in the storage and shared by
 * all tabs, so that opening tabs doesn't cause requests. The lock makes tabs wait for each other.
 */
export const getWeather = ({ lat, lon }) => navigator.locks.request('weather', async () => {
  const key = `${lat},${lon},${unit}`;
  const cache = await readCache('weather');
  const age = (entry) => Math.abs(Date.now() - entry.time);
  const known = cache[key];
  if (known && age(known) < FRESH) return known.value;
  try {
    const { current, daily } = await request('https://api.open-meteo.com/v1/forecast', {
      latitude: lat, longitude: lon, timezone: 'auto', forecast_days: 1, temperature_unit: unit,
      current: 'temperature_2m,weather_code,is_day',
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    });
    const value = {
      temperature: current.temperature_2m,
      code: current.weather_code,
      isDay: current.is_day === 1,
      max: daily.temperature_2m_max[0],
      min: daily.temperature_2m_min[0],
      rain: daily.precipitation_probability_max[0],
    };
    const others = Object.entries(cache).filter(([, entry]) => age(entry) < USABLE);
    await writeCache('weather', { ...Object.fromEntries(others), [key]: { time: Date.now(), value } });
    return value;
  } catch (error) {
    console.warn('Weather:', error.message);
    return known && age(known) < USABLE ? known.value : null;
  }
});
