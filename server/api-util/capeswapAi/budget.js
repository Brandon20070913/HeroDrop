/**
 * CapeSwap AI features: the daily budget.
 *
 * Every AI call adds its estimated cost (worked out from Anthropic's prices in claudeClient.js)
 * to today's total. A day runs from midnight to midnight Pacific time. When today's total
 * reaches AI_DAILY_BUDGET_USD (5 dollars unless set), every AI feature falls back to its plain,
 * non-AI way until midnight Pacific, and the log says so once:
 *   [capeswap-ai] {"result":"budget-reached",...}
 *
 * The total lives in the server's memory and is also written to a small file, so a restart
 * on the same machine keeps it. Render's free plan can start a fresh machine after a quiet
 * spell, which starts the total again: the spending limit in the Anthropic Console stays the
 * hard limit behind this one.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const settings = require('./settings');

const TIME_ZONE = 'America/Los_Angeles';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Today's date in Pacific time, as YYYY-MM-DD.
 *
 * @param {number?} now milliseconds
 * @returns {string}
 */
const pacificDay = (now = Date.now()) => dayFormat.format(new Date(now));

let clock = () => Date.now();
const state = { day: '', usd: 0, calls: 0, reachedLogged: false, loaded: false };

const filePath = (env = process.env) =>
  env.AI_BUDGET_FILE || path.join(os.tmpdir(), 'capeswap-ai-budget.json');

const log = entry => {
  console.log(`[capeswap-ai] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const load = env => {
  if (state.loaded) {
    return;
  }
  state.loaded = true;
  try {
    const saved = JSON.parse(fs.readFileSync(filePath(env), 'utf8'));
    if (saved && saved.day === pacificDay(clock()) && Number.isFinite(saved.usd)) {
      state.day = saved.day;
      state.usd = saved.usd;
      state.calls = Number.isFinite(saved.calls) ? saved.calls : 0;
    }
  } catch (e) {
    // No file yet, or it can't be read: start from zero
  }
};

const save = env => {
  if (process.env.JEST_WORKER_ID && !env.AI_BUDGET_FILE) {
    // Tests never write the real file
    return;
  }
  try {
    fs.writeFile(
      filePath(env),
      JSON.stringify({ day: state.day, usd: state.usd, calls: state.calls }),
      () => {}
    );
  } catch (e) {
    // Keeping the total in memory is enough
  }
};

const rollOver = env => {
  load(env);
  const day = pacificDay(clock());
  if (state.day !== day) {
    state.day = day;
    state.usd = 0;
    state.calls = 0;
    state.reachedLogged = false;
  }
};

/**
 * Has today's AI budget been used up?
 *
 * @param {Object?} env
 * @returns {boolean}
 */
const isReached = (env = process.env) => {
  rollOver(env);
  const reached = state.usd >= settings.dailyBudgetUsd(env);
  if (reached && !state.reachedLogged) {
    state.reachedLogged = true;
    log({
      result: 'budget-reached',
      day: state.day,
      estCostUsd: Math.round(state.usd * 10000) / 10000,
      budgetUsd: settings.dailyBudgetUsd(env),
      calls: state.calls,
    });
  }
  return reached;
};

/**
 * Adds one call's estimated cost to today's total.
 *
 * @param {number} usd
 * @param {Object?} env
 */
const addCost = (usd, env = process.env) => {
  rollOver(env);
  state.calls += 1;
  if (Number.isFinite(usd) && usd > 0) {
    state.usd += usd;
  }
  save(env);
};

/**
 * Today's total, for the review page and the tests.
 */
const today = (env = process.env) => {
  rollOver(env);
  return {
    day: state.day,
    usd: Math.round(state.usd * 10000) / 10000,
    calls: state.calls,
    budgetUsd: settings.dailyBudgetUsd(env),
  };
};

// Tests only
const resetForTests = ({ now } = {}) => {
  clock = now || (() => Date.now());
  state.day = '';
  state.usd = 0;
  state.calls = 0;
  state.reachedLogged = false;
  state.loaded = true;
};

module.exports = { pacificDay, isReached, addCost, today, resetForTests, TIME_ZONE };
