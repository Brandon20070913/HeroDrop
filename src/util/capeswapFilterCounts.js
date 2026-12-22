import { useEffect, useState } from 'react';

import { apiBaseUrl } from './api';
import { FACT_TAGS_PARAM } from './capeswapFactTags';

/**
 * CapeSwap search filters (RR-12): the item counts beside the options of the search filters, in
 * the browser. The server counts (POST /api/capeswap/filter-counts).
 *
 * The counts are an extra: they are asked for after the results are on the page, and without an
 * answer the filters simply have no numbers.
 */

const ADDRESS = '/api/capeswap/filter-counts';
// The server keeps its counts for 5 minutes. The browser keeps them only for going back and
// forth between two searches.
const KEEP_MS = 60 * 1000;
// Some counts can be missing when a search finds very many items. Ask again a little later.
const ASK_AGAIN_MS = 4 * 1000;
const ASK_AGAIN_TIMES = 2;

const COUNTED = /^(pub_[A-Za-z0-9_]{1,60}|keywords|price|minStock|stockMode)$/;
// Parts of a search the counts can't follow. "Collector facts" are picked out by the page
// itself while Sharetribe can't search on them.
const NOT_COUNTED = ['bounds', 'start', 'end', 'availability', 'seats', FACT_TAGS_PARAM];

/**
 * The part of a search that decides what it finds, as it was sent to Sharetribe. The page
 * number, the sorting and the fields asked for are left out.
 *
 * @param {Object} params what was sent
 * @returns {Object|null} null for a search the counts can't follow
 */
export const countableQuery = params => {
  const has = name => params?.[name] != null && params[name] !== '';
  if (!params || NOT_COUNTED.some(has)) {
    return null;
  }
  return Object.keys(params)
    .filter(name => COUNTED.test(name) && has(name))
    .reduce((all, name) => {
      const value = params[name];
      return { ...all, [name]: Array.isArray(value) ? value.join(',') : value };
    }, {});
};

const without = (query, names) =>
  Object.fromEntries(Object.entries(query).filter(([name]) => !names.includes(name)));

/**
 * What to ask the server: for each filter with counts, its options and the search without that
 * filter. A pick can end other filters (the grade range leaves when LEGO sets is picked), so an
 * option is counted with the filters that would stay.
 *
 * @param {Object} params
 * @param {Object?} params.countQuery the search as Sharetribe got it (countableQuery)
 * @param {Object} params.urlQueryParams the filters in the page's address
 * @param {Array<{ key: string, options: Array<string> }>} params.filters
 * @param {Function} params.keptParams (urlQueryParams) => the ones the page would keep
 * @returns {Array<{ key: string, options: Array<string>, query: Object }>}
 */
export const filterCountGroups = ({ countQuery, urlQueryParams = {}, filters, keptParams }) => {
  if (!countQuery) {
    return [];
  }
  return (filters || []).flatMap(({ key, options }) => {
    const param = `pub_${key}`;
    // Another category starts at its first level again
    const own =
      key === 'categoryLevel1' ? [1, 2, 3].map(level => `pub_categoryLevel${level}`) : [param];
    const picked = without(urlQueryParams, own);
    const groups = [];
    options.forEach(option => {
      const kept = keptParams({ ...picked, [param]: option });
      const gone = Object.keys(picked).filter(name => kept[name] == null);
      const query = without(countQuery, [...own, ...gone]);
      const name = JSON.stringify(query);
      const same = groups.find(group => group.name === name);
      if (same) {
        same.options.push(option);
      } else {
        groups.push({ name, key, options: [option], query });
      }
    });
    return groups.map(({ name, ...group }) => group);
  });
};

const known = new Map();

const fetchCounts = groups =>
  window
    .fetch(`${apiBaseUrl()}${ADDRESS}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groups }),
    })
    .then(response => (response.ok ? response.json() : null))
    .then(body => {
      if (!Array.isArray(body?.counts)) {
        return null;
      }
      return groups.reduce((all, { key }, i) => {
        const counts = Object.entries(body.counts[i] || {}).filter(([, n]) => Number.isInteger(n));
        return { ...all, [key]: { ...all[key], ...Object.fromEntries(counts) } };
      }, {});
    })
    .catch(() => null);

const isComplete = (groups, counts) =>
  groups.every(({ key, options }) => options.every(id => counts?.[key]?.[id] != null));

/**
 * Hook: the counts for these groups, by filter key and option: { universe: { marvel: 3 } }.
 * null until they are known, and for good when they can't be found.
 *
 * @param {Array<Object>} groups from filterCountGroups; an empty list asks for nothing
 * @returns {Object|null}
 */
export const useFilterCounts = groups => {
  const name = groups.length > 0 ? JSON.stringify(groups) : '';
  // Counts belong to one search: with another one on the page they are not shown any more
  const [answer, setAnswer] = useState({ name: '', counts: null });

  useEffect(() => {
    if (!name || typeof window.fetch !== 'function') {
      return undefined;
    }
    const hit = known.get(name);
    if (hit && Date.now() - hit.at < KEEP_MS) {
      setAnswer({ name, counts: hit.counts });
      return undefined;
    }
    let stopped = false;
    let again = null;
    const ask = round =>
      fetchCounts(groups).then(counts => {
        if (stopped || !counts) {
          return;
        }
        setAnswer({ name, counts });
        if (isComplete(groups, counts)) {
          known.set(name, { counts, at: Date.now() });
        } else if (round < ASK_AGAIN_TIMES) {
          again = setTimeout(() => ask(round + 1), ASK_AGAIN_MS);
        }
      });
    ask(0);
    return () => {
      stopped = true;
      clearTimeout(again);
    };
  }, [name]); // eslint-disable-line react-hooks/exhaustive-deps

  return answer.name === name ? answer.counts : null;
};

/**
 * Forget every count. For tests.
 */
export const clearFilterCounts = () => known.clear();
