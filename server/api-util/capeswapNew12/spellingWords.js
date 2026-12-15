/**
 * CapeSwap new 12 (5): the words the spelling help knows (capeswapSpellingCore.js).
 *
 * The titles of the newest listings on the site, read as a signed-out visitor (only public
 * listings), plus the search word lists in config/configCapeSwapSearch.js. Read at most once an
 * hour: until the first read is done the help waits for it, after that an old list keeps
 * answering while a new one is read.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');
const configCapeSwapSearch = require('../../../src/config/configCapeSwapSearch');
const { buildVocabulary } = require('../../../src/util/capeswapSpellingCore');

const REFRESH_MS = 60 * 60 * 1000;
const PER_PAGE = 100;
const PAGES = 5;
const GAP_MS = 1100;

const signedOutSdk = () =>
  sharetribeSdk.createInstance({
    clientId: process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID,
    tokenStore: sharetribeSdk.tokenStore.memoryStore(),
    ...(process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL
      ? { baseUrl: process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL }
      : {}),
  });

const listTexts = settings => [
  ...(settings?.typoWords || []),
  ...Object.entries(settings?.nicknames || {}).map(([nick, full]) => `${nick} ${full}`),
];

/**
 * @param {Object?} options (for tests)
 * @param {Function?} options.getSdk
 * @param {Function?} options.now
 * @param {Function?} options.pause
 * @returns {{ vocabulary: Function }}
 */
const createSpellingWords = (options = {}) => {
  const {
    getSdk = signedOutSdk,
    now = () => Date.now(),
    pause = ms => new Promise(resolve => setTimeout(resolve, ms)),
    settings = configCapeSwapSearch,
  } = options;
  let saved = null;
  let readAt = 0;
  let reading = null;

  const read = async () => {
    const sdk = getSdk();
    const titles = [];
    for (let page = 1; page <= PAGES; page += 1) {
      const response = await sdk.listings.query({
        page,
        perPage: PER_PAGE,
        sort: 'createdAt',
        'fields.listing': ['title'],
        'fields.image': [],
      });
      (response?.data?.data || []).forEach(l => titles.push(l?.attributes?.title));
      const totalPages = response?.data?.meta?.totalPages || 1;
      if (page >= totalPages) {
        break;
      }
      await pause(GAP_MS);
    }
    return buildVocabulary(titles, listTexts(settings));
  };

  const start = () => {
    if (!reading) {
      reading = read()
        .then(words => {
          saved = words;
          readAt = now();
          return words;
        })
        .catch(() => saved)
        .finally(() => {
          reading = null;
        });
    }
    return reading;
  };

  /**
   * The known words: the saved ones (reading new ones in the background when they are an hour
   * old), or, the first time, once they are read. Resolves to null when nothing could be read.
   *
   * @returns {Promise<Map<string, number>|null>}
   */
  const vocabulary = () => {
    if (saved) {
      if (now() - readAt >= REFRESH_MS) {
        start();
      }
      return Promise.resolve(saved);
    }
    return start();
  };

  return { vocabulary };
};

let shared = null;
const spellingWords = () => {
  shared = shared || createSpellingWords();
  return shared;
};

module.exports = { createSpellingWords, spellingWords, REFRESH_MS };
