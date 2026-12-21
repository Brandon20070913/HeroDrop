/**
 * CapeSwap sells in the US only, and its server runs in UTC. A date written from a moment in
 * time on a page the server draws (a review's date on a profile or item page) names this time
 * zone, so the server and the browser write the same day.
 *
 * Each in its own clock's time zone, a review left in a US evening is already the next day on
 * the server: the browser's first draw then differs from the server's page, and React throws the
 * page away and draws it again (errors 425 and 418 in the browser console).
 *
 * Pacific time is the mainland's latest: there a date never reads as tomorrow.
 */
export const SITE_TIME_ZONE = 'America/Los_Angeles';
