/**
 * CapeSwap AI features: the one place that talks to Claude (Anthropic's Messages API).
 *
 * Server only. The key comes from the environment variable ANTHROPIC_API_KEY and is only ever
 * put in the request header to Anthropic. It is never logged and never sent to a browser.
 *
 * This calls the API over plain HTTPS with Node's own fetch, so the site needs no new package.
 *
 * Every call writes one log line, "[capeswap-ai] {...}", with the feature, the model, the number
 * of photos, the size of the request, the tokens used and an estimated cost. Never the texts,
 * the photos, a name, an email or anything else about a person.
 */
const settings = require('./settings');
const budget = require('./budget');

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';

// When Claude's safety check declines a request, these models can hand it to Anthropic's
// recommended stand-in model inside the same call ("fallbacks").
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MODELS_WITH_FALLBACKS = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5-1|fable-5-2|fable-5)$/;

// US dollars per million tokens, for the estimate in the log and the daily budget only.
// Nothing is charged from it. A model not listed here is counted at the price of the most
// expensive one listed, so the daily budget still holds.
const PRICES = {
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
const UNKNOWN_MODEL_PRICE = PRICES['claude-fable-5-2'];

const RETRYABLE_STATUSES = [408, 409, 429, 500, 502, 503, 504, 529];

class AiError extends Error {
  /**
   * @param {string} code one of 'not-configured', 'site-limit', 'budget', 'timeout',
   *   'refused', 'failed', 'bad-output'
   * @param {string?} message
   * @param {number?} status the HTTP status from Anthropic, when there is one
   */
  constructor(code, message, status) {
    super(message || code);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

const defaultTransport = (url, options) => fetch(url, options);
let transport = defaultTransport;

/**
 * Tests only: replace the network with a fake, so tests never call Anthropic or cost money.
 * Pass nothing to go back to the real network.
 *
 * @param {Function?} fn (url, options) => Promise<{ ok, status, headers, json() }>
 */
const setTransportForTests = fn => {
  transport = fn || defaultTransport;
};

// The site-wide safety net: calls per day, all features together
const siteDay = { date: '', count: 0 };
const todayUtc = () => new Date().toISOString().slice(0, 10);
const takeSiteCall = () => {
  const date = todayUtc();
  if (siteDay.date !== date) {
    siteDay.date = date;
    siteDay.count = 0;
  }
  if (siteDay.count >= settings.siteCallsPerDay()) {
    return false;
  }
  siteDay.count += 1;
  return true;
};
const resetSiteCounterForTests = () => {
  siteDay.date = '';
  siteDay.count = 0;
};

const estimateCostUsd = (model, usage = {}) => {
  const price = PRICES[model] || UNKNOWN_MODEL_PRICE;
  const input = usage.input_tokens || 0;
  const cacheWrite = usage.cache_creation_input_tokens || 0;
  const cacheRead = usage.cache_read_input_tokens || 0;
  const output = usage.output_tokens || 0;
  const usd =
    (input * price.input +
      cacheWrite * price.input * 1.25 +
      cacheRead * price.cacheRead +
      output * price.output) /
    1000000;
  return Math.round(usd * 10000) / 10000;
};

const logCall = entry => {
  // One line per call, easy to find in Render's log with the word "capeswap-ai"
  console.log(`[capeswap-ai] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

/**
 * A saved answer was used, so the AI was not called and nothing was spent. One log line, so
 * the log shows how often saved answers save money.
 *
 * @param {string} feature
 */
const logCacheHit = feature => {
  logCall({ feature, cache: 'hit', estCostUsd: 0, result: 'ok' });
};

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Ask Claude once.
 *
 * @param {Object} params
 * @param {string} params.feature 'snap', 'import' or 'ask', for the log
 * @param {string} params.system the rules for this feature (cached by Anthropic between calls)
 * @param {Array<Object>} params.content the user turn: text and image blocks
 * @param {number} params.maxTokens the most Claude may write, thinking included
 * @param {string?} params.effort 'low', 'medium' or 'high': how hard Claude thinks
 * @param {Object?} params.schema a JSON schema: when given, the answer is parsed JSON of that shape
 * @param {number} params.timeoutMs give up after this long
 * @param {number?} params.imageCount for the log
 * @returns {Promise<Object|string>} parsed JSON when a schema is given, otherwise the text
 */
const callClaude = async params => {
  const {
    feature,
    system,
    content,
    maxTokens,
    effort = 'low',
    schema,
    timeoutMs,
    imageCount = 0,
  } = params;
  const env = process.env;

  if (!settings.hasKey(env)) {
    throw new AiError('not-configured');
  }
  if (budget.isReached(env)) {
    logCall({ feature, cache: 'miss', result: 'budget-reached' });
    throw new AiError('budget');
  }
  if (!takeSiteCall()) {
    logCall({ feature, cache: 'miss', result: 'site-limit' });
    throw new AiError('site-limit');
  }

  const model = settings.model(env);
  const useFallbacks = MODELS_WITH_FALLBACKS.test(model);
  const body = {
    model,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
    output_config: {
      effort,
      ...(schema ? { format: { type: 'json_schema', schema } } : {}),
    },
    ...(useFallbacks ? { fallbacks: 'default' } : {}),
  };
  const json = JSON.stringify(body);
  const headers = {
    'content-type': 'application/json',
    'x-api-key': env.ANTHROPIC_API_KEY.trim(),
    'anthropic-version': API_VERSION,
    ...(useFallbacks ? { 'anthropic-beta': FALLBACK_BETA } : {}),
  };

  const startedAt = Date.now();
  const logBase = {
    feature,
    cache: 'miss',
    model,
    images: imageCount,
    requestKB: Math.round(Buffer.byteLength(json) / 1024),
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        response = await transport(API_URL, {
          method: 'POST',
          headers,
          body: json,
          signal: controller.signal,
        });
      } catch (e) {
        if (controller.signal.aborted) {
          throw new AiError('timeout');
        }
        if (attempt === 2) {
          throw new AiError('failed', 'network');
        }
        await wait(800);
        continue;
      }
      if (response.ok || !RETRYABLE_STATUSES.includes(response.status) || attempt === 2) {
        break;
      }
      const retryAfter = parseFloat(response.headers?.get?.('retry-after'));
      await wait(Number.isFinite(retryAfter) ? Math.min(retryAfter, 5) * 1000 : 1000);
    }

    if (!response.ok) {
      throw new AiError('failed', `status ${response.status}`, response.status);
    }

    let data;
    try {
      data = await response.json();
    } catch (e) {
      throw new AiError('bad-output', 'not json');
    }
    const usage = data.usage || {};
    const answeredBy = data.model || model;
    const estCostUsd = estimateCostUsd(answeredBy, usage);
    budget.addCost(estCostUsd, env);
    logCall({
      ...logBase,
      answeredBy: answeredBy !== model ? answeredBy : undefined,
      inputTokens: usage.input_tokens,
      cacheReadTokens: usage.cache_read_input_tokens,
      cacheWriteTokens: usage.cache_creation_input_tokens,
      outputTokens: usage.output_tokens,
      estCostUsd,
      ms: Date.now() - startedAt,
      result: data.stop_reason === 'refusal' ? 'refused' : 'ok',
    });

    if (data.stop_reason === 'refusal') {
      throw new AiError('refused');
    }
    if (data.stop_reason === 'max_tokens') {
      throw new AiError('bad-output', 'cut off');
    }
    const text = (data.content || [])
      .filter(block => block && block.type === 'text')
      .map(block => block.text)
      .join('')
      .trim();

    if (!schema) {
      return text;
    }
    try {
      return JSON.parse(text);
    } catch (e) {
      throw new AiError('bad-output', 'answer is not json');
    }
  } catch (e) {
    const error = e instanceof AiError ? e : new AiError('failed', e && e.message);
    // Calls that got no usable answer from Anthropic are logged here; answered ones above.
    if (['timeout', 'failed'].includes(error.code)) {
      logCall({ ...logBase, ms: Date.now() - startedAt, result: error.code, status: error.status });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

module.exports = {
  callClaude,
  AiError,
  logCacheHit,
  estimateCostUsd,
  setTransportForTests,
  resetSiteCounterForTests,
  API_URL,
  API_VERSION,
};
