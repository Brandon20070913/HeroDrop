/**
 * CapeSwap new 12 (5): spelling help for a search that found nothing (user friction 6).
 *
 *   GET /api/capeswap/spelling?q=batmn%20figure
 *       answers { ok: true, suggestion: "batman figure" } or { ok: true, suggestion: null }
 *
 * Anyone may ask (searches are public). The words come from public listing titles, read at most
 * once an hour (api-util/capeswapNew12/spellingWords.js). No AI. 404 while the switch is off.
 */
const { isNew12On } = require('../api-util/capeswapNew12/switches');
const { spellingWords } = require('../api-util/capeswapNew12/spellingWords');
const { MAX_QUERY_LENGTH, spellingSuggestion } = require('../../src/util/capeswapSpellingCore');

const suggest = async (req, res, { env = process.env, words = spellingWords() } = {}) => {
  if (!isNew12On('spellingHelp', env)) {
    return res.status(404).json({ ok: false, error: 'not-found' });
  }
  const q = req.query?.q;
  if (typeof q !== 'string' || q.trim() === '' || q.length > MAX_QUERY_LENGTH) {
    return res.status(400).json({ ok: false, error: 'bad-request' });
  }
  try {
    const vocabulary = await words.vocabulary();
    const suggestion = vocabulary ? spellingSuggestion(q, vocabulary) : null;
    return res
      .status(200)
      .set('Cache-Control', 'no-store')
      .json({ ok: true, suggestion });
  } catch (e) {
    return res.status(200).json({ ok: true, suggestion: null });
  }
};

module.exports = { suggest };
