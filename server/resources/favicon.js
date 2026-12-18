/**
 * GET /favicon.ico
 *
 * CapeSwap (A6 "Errors"): the site's icon is the favicon set in Console (Branding). Every page
 * shows it through <link rel="icon"> tags (components/Page/Page.js). Browsers still ask for
 * /favicon.ico on a page without those tags: a members-only page opened while signed out (the
 * server sends an empty page that moves on to "Log in") and the plain error pages. The template
 * answered 404 there, which was a console error. Now the browser is sent to the Console favicon;
 * when there is none, the answer is 204 (no icon, and no error).
 *
 * The address is kept for an hour, so this asks Sharetribe at most once an hour.
 */
const sdkUtils = require('../api-util/sdk');

const KEEP_MS = 60 * 60 * 1000;
let kept = { url: null, at: 0 };

// The favicon variant to send: 32x32 when there is one, else the smallest square one
const pickVariantUrl = variants => {
  const list = Object.values(variants || {}).filter(v => v && typeof v.url === 'string');
  if (list.length === 0) {
    return null;
  }
  const exact = list.find(v => v.width === 32 && v.height === 32);
  if (exact) {
    return exact.url;
  }
  const sorted = [...list].sort((a, b) => (a.width || 0) - (b.width || 0));
  return sorted[0].url;
};

// The Console favicon's address from the branding asset's answer, or null
const faviconUrlOf = brandingResponse => {
  const data = brandingResponse?.data?.data?.[0]?.attributes?.data;
  const included = brandingResponse?.data?.included || [];
  const faviconId = data?.favicon?._ref?.id;
  const favicon = faviconId ? included.find(entity => entity.id === faviconId) : null;
  const url = pickVariantUrl(favicon?.attributes?.variants);
  return url && /^https:\/\//.test(url) ? url : null;
};

const sendNoIcon = res => {
  res.set('Cache-Control', 'public, max-age=600');
  res.status(204).end();
};

const faviconRoute = (req, res) => {
  const now = Date.now();
  const send = url => {
    if (!url) {
      return sendNoIcon(res);
    }
    res.set('Cache-Control', 'public, max-age=3600');
    return res.redirect(302, url);
  };
  if (kept.at && now - kept.at < KEEP_MS) {
    return send(kept.url);
  }
  return sdkUtils
    .fetchBranding(sdkUtils.getSdk(req, res))
    .then(response => {
      const url = faviconUrlOf(response);
      kept = { url, at: now };
      send(url);
    })
    .catch(() => {
      // Not kept: the next request asks again
      sendNoIcon(res);
    });
};

// Tests only
faviconRoute.resetForTests = () => {
  kept = { url: null, at: 0 };
};
faviconRoute.faviconUrlOf = faviconUrlOf;

module.exports = faviconRoute;
