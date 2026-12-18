/**
 * CapeSwap (A6 "Errors"): GET /favicon.ico sends the browser to the Console favicon, or answers
 * 204, never 404. Sharetribe is faked.
 */
jest.mock('../api-util/sdk', () => ({ getSdk: jest.fn(() => ({})), fetchBranding: jest.fn() }));

const sdkUtils = require('../api-util/sdk');
const faviconRoute = require('./favicon');

const brandingAnswer = variants => ({
  data: {
    data: [{ attributes: { data: { favicon: { _ref: { id: 'icon-1' } } } } }],
    included: [{ id: 'icon-1', type: 'imageAsset', attributes: { variants } }],
  },
});

const VARIANTS = {
  square16: { url: 'https://example.imgix.net/icon?w=16', width: 16, height: 16 },
  square32: { url: 'https://example.imgix.net/icon?w=32', width: 32, height: 32 },
  square48: { url: 'https://example.imgix.net/icon?w=48', width: 48, height: 48 },
};

const mockRes = () => {
  const res = { statusCode: 200, headers: {}, location: null, ended: false };
  res.set = (name, value) => {
    res.headers[name] = value;
    return res;
  };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.redirect = (code, url) => {
    res.statusCode = code;
    res.location = url;
    res.ended = true;
  };
  res.end = () => {
    res.ended = true;
  };
  return res;
};

beforeEach(() => {
  faviconRoute.resetForTests();
  sdkUtils.fetchBranding.mockReset();
});

describe('GET /favicon.ico', () => {
  it('sends the browser to the 32x32 Console favicon', async () => {
    sdkUtils.fetchBranding.mockResolvedValue(brandingAnswer(VARIANTS));
    const res = mockRes();
    await faviconRoute({}, res);
    expect(res.statusCode).toBe(302);
    expect(res.location).toBe(VARIANTS.square32.url);
  });

  it('keeps the address, so Sharetribe is asked once', async () => {
    sdkUtils.fetchBranding.mockResolvedValue(brandingAnswer(VARIANTS));
    await faviconRoute({}, mockRes());
    const res = mockRes();
    await faviconRoute({}, res);
    expect(res.statusCode).toBe(302);
    expect(sdkUtils.fetchBranding).toHaveBeenCalledTimes(1);
  });

  it('uses the smallest icon when there is no 32x32 one', () => {
    const { square32, ...others } = VARIANTS;
    expect(faviconRoute.faviconUrlOf(brandingAnswer(others))).toBe(VARIANTS.square16.url);
  });

  it('answers 204, not 404, when Console has no favicon', async () => {
    sdkUtils.fetchBranding.mockResolvedValue({
      data: { data: [{ attributes: { data: {} } }], included: [] },
    });
    const res = mockRes();
    await faviconRoute({}, res);
    expect(res.statusCode).toBe(204);
    expect(res.ended).toBe(true);
  });

  it('answers 204 when Sharetribe cannot be reached, and asks again next time', async () => {
    sdkUtils.fetchBranding.mockRejectedValueOnce(new Error('down'));
    const res = mockRes();
    await faviconRoute({}, res);
    expect(res.statusCode).toBe(204);
    sdkUtils.fetchBranding.mockResolvedValue(brandingAnswer(VARIANTS));
    const next = mockRes();
    await faviconRoute({}, next);
    expect(next.statusCode).toBe(302);
  });

  it('never sends the browser to an address that is not https', () => {
    expect(
      faviconRoute.faviconUrlOf(
        brandingAnswer({ square32: { url: 'javascript:alert(1)', width: 32, height: 32 } })
      )
    ).toBe(null);
  });
});
