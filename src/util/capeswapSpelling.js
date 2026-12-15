/**
 * CapeSwap new 12 (5): "Did you mean ...?" for a search that found nothing (user friction 6).
 * Switch: NEW12_SPELLING_HELP_ENABLED. The words are fixed on the site's server
 * (GET /api/capeswap/spelling, from capeswapSpellingCore.js).
 */
import { useEffect, useState } from 'react';
import { apiBaseUrl } from './api';

const ADDRESS = '/api/capeswap/spelling';

/**
 * Asks the server how to fix the words. Resolves to the fixed words, or null.
 *
 * @param {string} words
 * @returns {Promise<string|null>}
 */
export const fetchSpelling = words => {
  if (!words || typeof window === 'undefined' || typeof window.fetch !== 'function') {
    return Promise.resolve(null);
  }
  return window
    .fetch(`${apiBaseUrl()}${ADDRESS}?q=${encodeURIComponent(words)}`, {
      credentials: 'include',
    })
    .then(response => (response.ok ? response.json() : null))
    .then(body =>
      typeof body?.suggestion === 'string' && body.suggestion ? body.suggestion : null
    )
    .catch(() => null);
};

/**
 * The fixed words for these words, once the server has answered. Null while asking, when there
 * is nothing to fix, and for no words at all.
 *
 * @param {string} words what was searched ('' asks nothing)
 * @returns {string|null}
 */
export const useSpellingSuggestion = words => {
  const [answer, setAnswer] = useState({ words: '', suggestion: null });
  useEffect(() => {
    if (!words) {
      return undefined;
    }
    let stopped = false;
    fetchSpelling(words).then(suggestion => {
      if (!stopped) {
        setAnswer({ words, suggestion });
      }
    });
    return () => {
      stopped = true;
    };
  }, [words]);
  const { suggestion } = answer;
  return answer.words === words && suggestion && suggestion !== words.trim().toLowerCase()
    ? suggestion
    : null;
};

/**
 * The same search with other words: the filters stay, the page number goes.
 *
 * @param {Array<{name: string, value: string}>} params the search's parts, decoded
 * @param {string} words the new words
 * @returns {string} e.g. "/s?keywords=batman%20figure&pub_categoryLevel1=statues"
 */
export const searchWithWords = (params, words) => {
  const rest = (params || []).filter(p => p.name !== 'keywords' && p.name !== 'page' && p.value);
  return `/s?${[{ name: 'keywords', value: words }, ...rest]
    .map(p => `${p.name}=${encodeURIComponent(p.value)}`)
    .join('&')}`;
};
