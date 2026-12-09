const { createForecastCache, fetchForecast, weatherAlertFor } = require('./weather');
const { cleanZip, pointOfZip } = require('./zipPoints');

const day = (d, isDaytime, tempF, rainPercent = null) => ({
  day: d,
  isDaytime,
  tempF,
  rainPercent,
});

// A fake weather service: the "points" answer, then the forecast
const fakeFetch = ({ periods, city = 'Phoenix', fail = false } = {}) =>
  jest.fn(async url => {
    if (fail) {
      return { ok: false, status: 500 };
    }
    if (url.includes('/points/')) {
      return {
        ok: true,
        json: async () => ({
          properties: {
            forecast: 'https://api.weather.gov/gridpoints/PSR/158,57/forecast',
            timeZone: 'America/Phoenix',
            relativeLocation: { properties: { city, state: 'AZ' } },
          },
        }),
      };
    }
    return { ok: true, json: async () => ({ properties: { periods } }) };
  });

describe('Heat & Rain Alert (14): ZIP codes to map points', () => {
  it('finds a ZIP, rounded to about 1 km, and stands in for a PO box ZIP', () => {
    expect(pointOfZip('90210')).toEqual({ lat: 34.1, lon: -118.41, zip: '90210' });
    expect(pointOfZip('90210-1234').zip).toBe('90210');
    // 85001 is for PO boxes only: the nearest Phoenix ZIP stands in
    expect(pointOfZip('85001').zip).toBe('85003');
    expect(pointOfZip('00000')).toBe(null);
    expect(pointOfZip('SW1A 1AA')).toBe(null);
    expect(cleanZip(' 02139 ')).toBe('02139');
  });
});

describe('Heat & Rain Alert (14): the forecast', () => {
  const periods = [
    {
      startTime: '2026-12-10T06:00:00-07:00',
      isDaytime: true,
      temperature: 104,
      temperatureUnit: 'F',
      probabilityOfPrecipitation: { value: 10 },
    },
    {
      startTime: '2026-12-10T18:00:00-07:00',
      isDaytime: false,
      temperature: 20,
      temperatureUnit: 'C',
      probabilityOfPrecipitation: { value: null },
    },
  ];

  it('sends only the map point, with the contact the weather service asks for', async () => {
    const fetchImpl = fakeFetch({ periods });
    const forecast = await fetchForecast({ lat: 33.45, lon: -112.08 }, fetchImpl);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.weather.gov/points/33.45,-112.08');
    expect(fetchImpl.mock.calls[0][1].headers['User-Agent']).toContain('support@capeswap.com');
    expect(forecast).toEqual({
      place: 'Phoenix',
      timeZone: 'America/Phoenix',
      periods: [day('2026-12-10', true, 104, 10), day('2026-12-10', false, 68, null)],
    });
  });

  it('gives nothing when the weather service fails, or points somewhere else', async () => {
    expect(await fetchForecast({ lat: 1, lon: 2 }, fakeFetch({ fail: true }))).toBe(null);
    const elsewhere = jest.fn(async () => ({
      ok: true,
      json: async () => ({ properties: { forecast: 'https://example.com/forecast' } }),
    }));
    expect(await fetchForecast({ lat: 1, lon: 2 }, elsewhere)).toBe(null);
    expect(elsewhere).toHaveBeenCalledTimes(1);
  });

  it('keeps each place for 3 hours', async () => {
    let now = Date.parse('2026-12-08T12:00:00Z');
    const fetchImpl = fakeFetch({ periods });
    const forecast = createForecastCache({ fetchImpl, now: () => now });
    await forecast({ lat: 33.45, lon: -112.08 });
    await forecast({ lat: 33.45, lon: -112.08 });
    expect(fetchImpl).toHaveBeenCalledTimes(2); // points + forecast, once
    now += 3 * 60 * 60 * 1000 + 1;
    await forecast({ lat: 33.45, lon: -112.08 });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
});

describe('Heat & Rain Alert (14): the alert', () => {
  // Tuesday, Dec 8 2026
  const today = '2026-12-08';
  const buyer = {
    place: 'Phoenix',
    periods: [
      day('2026-12-08', true, 80, 10),
      day('2026-12-10', true, 104, 30),
      day('2026-12-10', false, 70, 70),
      day('2026-12-12', true, 112, 0), // past the 4 days
    ],
  };

  it('heat: the hottest day of the next 4 at 90°F or more, at either place', () => {
    const seller = { place: 'Tucson', periods: [day('2026-12-09', true, 99, 0)] };
    expect(weatherAlertFor({ today, buyer, seller })).toEqual({
      heat: { tempF: 104, place: 'Phoenix', day: '2026-12-10' },
      // ships Tue, delivered 2 business days later: Thu, Dec 10, 70% at night
      rain: { percent: 70, day: '2026-12-10' },
    });
    const hotterSeller = { place: 'Tucson', periods: [day('2026-12-09', true, 106, 0)] };
    expect(weatherAlertFor({ today, buyer, seller: hotterSeller }).heat).toEqual({
      tempF: 106,
      place: 'Tucson',
      day: '2026-12-09',
    });
  });

  it('rain: 60% or more at the buyer on the expected delivery day only', () => {
    const mild = { place: 'Seattle', periods: [day('2026-12-10', true, 50, 59)] };
    expect(weatherAlertFor({ today, buyer: mild })).toBe(null);
    const wet = { place: 'Seattle', periods: [day('2026-12-09', true, 50, 90)] };
    expect(weatherAlertFor({ today, buyer: wet })).toBe(null);
    const deliveryDay = { place: 'Seattle', periods: [day('2026-12-10', true, 50, 60)] };
    expect(weatherAlertFor({ today, buyer: deliveryDay })).toEqual({
      heat: null,
      rain: { percent: 60, day: '2026-12-10' },
    });
  });

  it('nothing when the buyer asked to ship after the forecast ends, or no forecast', () => {
    expect(weatherAlertFor({ today, shipAfter: '2026-12-14', buyer })).toBe(null);
    expect(weatherAlertFor({ today, buyer: null, seller: null })).toBe(null);
  });
});
