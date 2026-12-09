/**
 * CapeSwap away mode (fix #34) in the browser: reading "Away until" from a profile, the dates a
 * seller can pick, and the calls to the server (server/api/capeswapAway.js).
 */
import { useEffect, useState } from 'react';

import configAway from '../config/configCapeSwapAway';
import { apiBaseUrl } from './api';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The date a seller is away until ('2027-01-05'), or null when they aren't away (or the date
 * has come and the server hasn't caught up yet).
 *
 * @param {Object?} user any user entity
 * @param {number?} nowMs
 * @returns {string|null}
 */
export const awayUntilOf = (user, nowMs = Date.now()) => {
  const publicData = user?.attributes?.profile?.publicData || {};
  const until = publicData.awayUntil;
  if (typeof until !== 'string' || !DATE_PATTERN.test(until)) {
    return null;
  }
  const reopenMs = Date.parse(publicData.awayReopenAt);
  return Number.isFinite(reopenMs) && reopenMs <= nowMs ? null : until;
};

/**
 * "Jan 5" (the year too when it isn't this year's).
 *
 * @param {Object} intl
 * @param {string} until 'YYYY-MM-DD'
 * @param {number?} nowMs
 * @returns {string}
 */
export const formatAwayDate = (intl, until, nowMs = Date.now()) => {
  const date = new Date(`${until}T12:00:00Z`);
  const sameYear = date.getUTCFullYear() === new Date(nowMs).getUTCFullYear();
  return intl.formatDate(date, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
};

const pad = n => `${n}`.padStart(2, '0');

// 'YYYY-MM-DD' of a date where the seller is
export const localDateString = date =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * The dates the seller can pick: tomorrow to 90 days from today (configCapeSwapAway.js).
 *
 * @param {Date?} now
 * @returns {{ min: string, max: string }}
 */
export const awayDateBounds = (now = new Date()) => {
  const day = offset =>
    localDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
  return { min: day(1), max: day(configAway.maxDays) };
};

/**
 * The moment the picked date starts where the seller is: their listings open then.
 *
 * @param {string} until 'YYYY-MM-DD'
 * @returns {string|null} ISO time
 */
export const reopenAtFor = until => {
  if (!DATE_PATTERN.test(until || '')) {
    return null;
  }
  const [y, m, d] = until.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
};

let availablePromise = null;

/**
 * Is away mode on for this site? Asked once per page load. Off until the server says so.
 */
export const fetchAwayAvailable = () => {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve(false);
  }
  if (!availablePromise) {
    availablePromise = window
      .fetch(`${apiBaseUrl()}/api/capeswap/away`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      .then(res => (res.ok ? res.json() : null))
      .then(body => body?.available === true)
      .catch(() => false);
  }
  return availablePromise;
};

// Tests only
export const resetAwayForTests = () => {
  availablePromise = null;
};

/**
 * React hook: is away mode on? False on the server render and until the answer comes.
 */
export const useAwayAvailable = () => {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    fetchAwayAvailable().then(on => {
      if (active) {
        setAvailable(on);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return available;
};

/**
 * Turns away mode on ('on', with { until, reopenAt }) or off ('off'). Never throws.
 *
 * @returns {Promise<Object>} the server's answer, or { ok: false, error }
 */
export const postAway = (action, body = {}) =>
  window
    .fetch(`${apiBaseUrl()}/api/capeswap/away/${action}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    })
    .then(res => res.json().catch(() => ({ ok: false, error: 'failed' })))
    .catch(() => ({ ok: false, error: 'failed' }));
