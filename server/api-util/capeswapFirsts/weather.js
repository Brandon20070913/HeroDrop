/**
 * CapeSwap Heat & Rain Alert (14): the forecast from the US weather service (api.weather.gov,
 * free, no key) and the alert worked out from it.
 *
 * Only a map point rounded to about 1 km goes to the weather service (zipPoints.js), never an
 * address or a name. Each place's forecast is kept in this server's memory for 3 hours
 * (configFirsts.js weatherCacheHours). When the weather service doesn't answer, there is no
 * alert: the order page shows nothing.
 */
const configFirsts = require('../../../src/config/configFirsts');
const core = require('../../../src/util/capeswapFirstsCore');

const API = 'https://api.weather.gov';
const TIMEOUT_MS = 8000;
const FAILED_CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 2000;

const userAgent = () => `CapeSwap shipping weather alerts (${configFirsts.weatherContact})`;

// ================ The weather service ================ //

const getJson = async (url, fetchImpl) => {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), TIMEOUT_MS) : null;
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': userAgent(), Accept: 'application/geo+json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res || !res.ok) {
      return null;
    }
    return await res.json();
  } catch (e) {
    return null;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
};

const toF = (temperature, unit) =>
  typeof temperature !== 'number'
    ? null
    : unit === 'C'
    ? Math.round((temperature * 9) / 5 + 32)
    : Math.round(temperature);

/**
 * The forecast of one map point, in a plain form:
 * { place: "Phoenix", timeZone, periods: [{ day: "YYYY-MM-DD", isDaytime, tempF, rainPercent }] }
 * or null when the weather service doesn't answer (or the point is outside its area).
 *
 * @param {{ lat: number, lon: number }} point
 * @param {Function} fetchImpl
 * @returns {Promise<Object|null>}
 */
const fetchForecast = async (point, fetchImpl) => {
  const where = `${point.lat.toFixed(2)},${point.lon.toFixed(2)}`;
  const points = await getJson(`${API}/points/${where}`, fetchImpl);
  const forecastUrl = points?.properties?.forecast;
  // Only follow a link to the weather service itself
  if (typeof forecastUrl !== 'string' || !forecastUrl.startsWith(`${API}/`)) {
    return null;
  }
  const forecast = await getJson(forecastUrl, fetchImpl);
  const periods = forecast?.properties?.periods;
  if (!Array.isArray(periods) || periods.length === 0) {
    return null;
  }
  return {
    place: points.properties.relativeLocation?.properties?.city || null,
    timeZone: points.properties.timeZone || null,
    periods: periods
      .filter(p => typeof p?.startTime === 'string' && core.isCalendarDay(p.startTime.slice(0, 10)))
      .map(p => ({
        // The start time is written in the place's own time: its first 10 letters are the day
        day: p.startTime.slice(0, 10),
        isDaytime: p.isDaytime === true,
        tempF: toF(p.temperature, p.temperatureUnit),
        rainPercent:
          typeof p.probabilityOfPrecipitation?.value === 'number'
            ? p.probabilityOfPrecipitation.value
            : null,
      })),
  };
};

/**
 * A forecast fetcher that keeps each place's answer for 3 hours (a failed one for 10 minutes).
 *
 * @param {Object} [options] { fetchImpl, now } for tests
 * @returns {Function} (point) => Promise<forecast|null>
 */
const createForecastCache = ({ fetchImpl = global.fetch, now = Date.now } = {}) => {
  const cache = new Map();
  const keepMs = configFirsts.weatherCacheHours * 60 * 60 * 1000;
  return async point => {
    const key = `${point.lat.toFixed(2)},${point.lon.toFixed(2)}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < (hit.value ? keepMs : FAILED_CACHE_MS)) {
      return hit.value;
    }
    const value = typeof fetchImpl === 'function' ? await fetchForecast(point, fetchImpl) : null;
    if (cache.size >= CACHE_MAX) {
      cache.delete(cache.keys().next().value);
    }
    cache.set(key, { at: now(), value });
    return value;
  };
};

// ================ The alert ================ //

// The day itself when it is a business day, otherwise the next business day
const nextBusinessDayFrom = day => core.addBusinessDays(core.addCalendarDays(day, -1), 1);

/**
 * The alert for an order that is ready to ship, from the two forecasts.
 *
 * - Heat: the hottest day of the next 4 at 90°F or more, at either place:
 *   { tempF, place, day }.
 * - Rain: a 60% or higher chance of rain at the buyer's on the expected delivery day (the day it
 *   ships, plus 2 business days): { percent, day }.
 * Days are "YYYY-MM-DD" in the place's own time. Nothing when the order ships later than the
 * forecast reaches.
 *
 * @param {Object} params
 * @param {string} params.today "YYYY-MM-DD"
 * @param {string?} params.shipAfter the buyer's "Ship after" day (12), if any
 * @param {Object?} params.buyer the forecast at the buyer's ZIP
 * @param {Object?} params.seller the forecast at the seller's ship-from ZIP
 * @param {Object} [params.rules] the numbers in configFirsts.js
 * @returns {{ heat: Object|null, rain: Object|null }|null} null when there is nothing to say
 */
const weatherAlertFor = ({ today, shipAfter, buyer, seller, rules = configFirsts }) => {
  const lastDay = core.addCalendarDays(today, rules.weatherForecastDays - 1);
  const startDay = core.isCalendarDay(shipAfter) && shipAfter > today ? shipAfter : today;
  const shipDay = nextBusinessDayFrom(startDay);
  if (shipDay > lastDay) {
    return null;
  }
  const inWindow = p => p.day >= today && p.day <= lastDay;

  const heat = [buyer, seller]
    .filter(Boolean)
    .flatMap(forecast =>
      forecast.periods
        .filter(p => inWindow(p) && p.isDaytime && typeof p.tempF === 'number')
        .map(p => ({ tempF: p.tempF, place: forecast.place, day: p.day }))
    )
    .filter(h => h.tempF >= rules.weatherHeatF)
    .reduce((hottest, h) => (!hottest || h.tempF > hottest.tempF ? h : hottest), null);

  const deliveryDay = core.addBusinessDays(shipDay, rules.weatherDeliveryBusinessDays);
  const rainPercent = (buyer?.periods || [])
    .filter(p => p.day === deliveryDay && inWindow(p) && typeof p.rainPercent === 'number')
    .reduce((most, p) => Math.max(most, p.rainPercent), -1);
  const rain =
    rainPercent >= rules.weatherRainPercent ? { percent: rainPercent, day: deliveryDay } : null;

  return heat || rain ? { heat: heat || null, rain } : null;
};

module.exports = { createForecastCache, fetchForecast, weatherAlertFor, userAgent };
