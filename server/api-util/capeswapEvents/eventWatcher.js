/**
 * CapeSwap event watcher: ONE server job that reads Sharetribe's events feed (new and changed
 * listings, new messages, order steps) once a minute and hands each event to the checks that
 * care about it (the "handlers", see index.js in this folder).
 *
 * It remembers where it stopped. The place (the number of the last event it handled) is saved
 * in the server's private notebook (capeswapSafety/keeper.js), so after a restart, a deploy or
 * a sleep it carries on from the same event and nothing is skipped. Without a notebook the
 * place lives in memory only, and a fresh start looks back 10 minutes.
 *
 * The very first start (nothing saved yet) also looks back 10 minutes, not at the whole
 * history: old listings and old messages are not checked again.
 *
 * Every event is handled at least once. When a check fails (Sharetribe is slow, say), the
 * watcher does not move on: it tries the same events again on the next look, up to 3 times,
 * then moves on and writes a log line. So every handler must be safe to run twice.
 */
const PER_PAGE = 100;
const MAX_PAGES = 10;
const MAX_TRIES = 3;
const DEFAULT_LOOKBACK_MS = 10 * 60 * 1000;
const PLACE_KEY = 'capeswapEventPlace';

/**
 * Where the place is kept: in the notebook when there is one, otherwise in memory.
 *
 * @param {Object|null} keeper from capeswapSafety/keeper.js
 * @returns {{ read: Function, write: Function, saved: boolean }}
 */
const createPlace = keeper => {
  let inMemory = null;
  if (!keeper) {
    return {
      saved: false,
      read: async () => inMemory,
      write: async sequenceId => {
        inMemory = sequenceId;
      },
    };
  }
  return {
    saved: true,
    read: async () => {
      const value = await keeper.read(PLACE_KEY, { fresh: true });
      return Number.isFinite(value?.sequenceId) ? value.sequenceId : null;
    },
    write: async (sequenceId, at = new Date().toISOString()) => {
      await keeper.update(PLACE_KEY, current =>
        // Never step backwards (two servers reading the same marketplace)
        Number.isFinite(current?.sequenceId) && current.sequenceId >= sequenceId
          ? undefined
          : { sequenceId, at }
      );
    },
  };
};

/**
 * @param {Object} options
 * @param {Object} options.client the Integration API client
 * @param {Array} options.handlers [{ name, eventTypes: [...], handle: async events => {} }]
 * @param {Object?} options.place from createPlace
 * @param {number?} options.lookbackMs how far back a start without a saved place reads
 * @param {Function?} options.now () => milliseconds
 * @param {Function?} options.log entry => void
 * @returns {{ pollOnce: Function, state: Function }}
 */
const createEventWatcher = options => {
  const {
    client,
    handlers,
    place = createPlace(null),
    lookbackMs = DEFAULT_LOOKBACK_MS,
    now = () => Date.now(),
    log = () => {},
  } = options;
  const eventTypes = [...new Set(handlers.flatMap(h => h.eventTypes))];

  let lastSequenceId = null;
  let loaded = false;
  let running = false;
  let unsaved = false;
  let stuck = { at: null, tries: 0 };

  const loadPlace = async () => {
    if (loaded) {
      return;
    }
    const saved = await place.read();
    lastSequenceId = Number.isFinite(saved) ? saved : null;
    loaded = true;
  };

  const savePlace = async () => {
    try {
      await place.write(lastSequenceId, new Date(now()).toISOString());
      unsaved = false;
    } catch (e) {
      // Kept in memory; the next look tries to save it again
      unsaved = true;
      log({ event: 'place-not-saved', status: e?.status || null });
    }
  };

  /**
   * One look: read the new events, page by page, and hand them to the handlers.
   *
   * @returns {Promise<Object>} { events, failed } counts, or { busy: true } / { failed: true }
   */
  const pollOnce = async () => {
    if (running || eventTypes.length === 0) {
      return { busy: running, events: 0, failed: 0 };
    }
    running = true;
    let total = 0;
    let failed = 0;
    try {
      await loadPlace();
      const startedAt = lastSequenceId;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const where =
          lastSequenceId != null
            ? { startAfterSequenceId: lastSequenceId }
            : { createdAtStart: new Date(now() - lookbackMs).toISOString() };
        const res = await client.get('events/query', {
          ...where,
          eventTypes: eventTypes.join(','),
          perPage: PER_PAGE,
        });
        const events = res?.data || [];
        if (events.length === 0) {
          break;
        }
        let pageFailed = 0;
        for (const handler of handlers) {
          const mine = events.filter(e => handler.eventTypes.includes(e?.attributes?.eventType));
          if (mine.length === 0) {
            continue;
          }
          try {
            const result = await handler.handle(mine);
            pageFailed += Number(result?.failed) || 0;
          } catch (e) {
            pageFailed += 1;
            log({ event: 'handler-failed', handler: handler.name, status: e?.status || null });
          }
        }
        const pageStart = lastSequenceId == null ? 'start' : lastSequenceId;
        if (pageFailed > 0) {
          stuck =
            stuck.at === pageStart
              ? { at: pageStart, tries: stuck.tries + 1 }
              : { at: pageStart, tries: 1 };
          if (stuck.tries < MAX_TRIES) {
            // Try these events again on the next look
            failed += pageFailed;
            break;
          }
          log({ event: 'moved-on-after-failures', from: pageStart, tries: stuck.tries });
        }
        stuck = { at: null, tries: 0 };
        failed += pageFailed;
        total += events.length;
        const newest = events.reduce(
          (max, e) =>
            Number.isFinite(e?.attributes?.sequenceId)
              ? Math.max(max, e.attributes.sequenceId)
              : max,
          lastSequenceId == null ? -Infinity : lastSequenceId
        );
        if (Number.isFinite(newest)) {
          lastSequenceId = newest;
        }
        if (events.length < PER_PAGE) {
          break;
        }
      }
      if (lastSequenceId != null && (lastSequenceId !== startedAt || unsaved)) {
        await savePlace();
      }
      if (total > 0 || failed > 0) {
        log({ event: 'poll', events: total, failed });
      }
      return { events: total, failed };
    } catch (e) {
      log({ event: 'poll-failed', status: e?.status || null });
      return { events: total, failed: true };
    } finally {
      running = false;
    }
  };

  return { pollOnce, state: () => ({ lastSequenceId, eventTypes }) };
};

module.exports = { createEventWatcher, createPlace, PLACE_KEY, DEFAULT_LOOKBACK_MS };
