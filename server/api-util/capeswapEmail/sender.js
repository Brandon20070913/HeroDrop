/**
 * CapeSwap email sender, for emails that are not about an order (the cart reminder).
 *
 * Sharetribe sends the order emails itself. Anything else goes through an outside email
 * service. Until one is set, createSender() answers null and nothing is sent.
 *
 *   CAPESWAP_EMAIL_PROVIDER   which service sends:
 *                               resend   Resend (resend.com); also needs RESEND_API_KEY
 *                               log      a practice run that sends nothing and writes what it
 *                                        would have sent (counts only) to the server log
 *   RESEND_API_KEY            the key Resend gives you. A secret: .env and Render only.
 *   CAPESWAP_EMAIL_FROM       the sender, e.g. CapeSwap <hello@send.capeswap.com>, on a domain
 *                             the email service has checked
 *   CAPESWAP_EMAIL_POSTAL_ADDRESS   the postal address printed at the bottom of every
 *                             marketing email (the law asks for one)
 *
 * To connect another service: add it to PROVIDERS below. A provider is a function that gets
 * { from, env, transport } and answers null (not set up) or { name, label, dryRun: false,
 * send(message) }, where message is { to, subject, text, html, headers, idempotencyKey } and
 * send answers a promise of:
 *
 *   { ok: true }
 *   { ok: false, status, error, detail, notSent, stop }
 *       notSent  true when the service said no before taking the email, so it is safe to
 *                try that email again later
 *       stop     'quota' | 'rate' | 'setup' when the next emails would be refused too
 *                (a sending limit, or a wrong key or sender), else null
 *
 * The log never holds an address, a name or a key.
 */
const log = entry => {
  console.log(`[capeswap-email] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const clean = value => (typeof value === 'string' ? value.trim() : '');

const wait = ms =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

// ================ Practice run ================ //

// Nothing leaves the server.
const createLogSender = () => ({
  name: 'log',
  label: 'log',
  dryRun: true,
  send: async message => {
    log({ event: 'would-send', subjectLength: `${message?.subject || ''}`.length });
    return { ok: true, dryRun: true };
  },
});

// ================ Resend ================ //
//
// One email per request, plain HTTPS, no extra package. From Resend's API pages (read
// Dec 9, 2026): POST https://api.resend.com/emails with "Authorization: Bearer <key>" and a
// User-Agent (requests without one are refused). The same Idempotency-Key within 24 hours
// never sends an email twice. 429 means a limit: 10 requests a second, or the plan's daily
// (free plan: 100) or monthly quota.

const RESEND_URL = 'https://api.resend.com/emails';
const RESEND_USER_AGENT = 'capeswap-web/1.0';
const SEND_TIMEOUT_MS = 15 * 1000;
const MAX_RETRY_WAIT_MS = 5 * 1000;
const QUOTA_ERRORS = ['daily_quota_exceeded', 'monthly_quota_exceeded'];

const defaultTransport = (url, options) => fetch(url, options);

/**
 * What an answer that is not a success means for the caller.
 */
const resendRefusal = (status, errorName) => {
  if (status === 429) {
    return { notSent: true, stop: QUOTA_ERRORS.includes(errorName) ? 'quota' : 'rate' };
  }
  if (status === 401 || status === 403) {
    // A missing or wrong key, or a sender on a domain Resend has not checked
    return { notSent: true, stop: 'setup' };
  }
  if (status >= 400 && status < 500) {
    // This one email was refused (an address Resend won't take, for example)
    return { notSent: true, stop: null };
  }
  // 5xx: nobody knows whether it went out
  return { notSent: false, stop: null };
};

const createResendSender = ({ from, env, transport = defaultTransport, pause = wait }) => {
  const key = clean(env.RESEND_API_KEY);
  if (!key) {
    return null;
  }
  const post = async message => {
    const { to, subject, text, html, headers, idempotencyKey } = message || {};
    const response = await transport(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'User-Agent': RESEND_USER_AGENT,
        ...(idempotencyKey ? { 'Idempotency-Key': `${idempotencyKey}`.slice(0, 256) } : {}),
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        text,
        html,
        ...(headers && Object.keys(headers).length > 0 ? { headers } : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    const status = response?.status || 0;
    if (status >= 200 && status < 300) {
      return { ok: true };
    }
    const body = await Promise.resolve()
      .then(() => response.json())
      .catch(() => null);
    const error = clean(body?.name || body?.error?.name).slice(0, 60);
    const detail = clean(body?.message || body?.error?.message).slice(0, 200);
    const retryAfter = Number(response?.headers?.get?.('retry-after'));
    return {
      ok: false,
      status,
      error,
      detail,
      retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000,
      ...resendRefusal(status, error),
    };
  };
  // One more try is safe only with an Idempotency-Key, or when the service said it took nothing
  const tryAgain = (result, message) =>
    result.stop === 'rate' || (!result.notSent && !!message?.idempotencyKey);

  return {
    name: 'resend',
    label: 'Resend',
    dryRun: false,
    send: async message => {
      let result;
      try {
        result = await post(message);
      } catch (e) {
        // No answer at all (the network, or the time ran out)
        result = {
          ok: false,
          status: 0,
          error: 'no-answer',
          detail: '',
          notSent: false,
          stop: null,
        };
      }
      if (!result.ok && tryAgain(result, message)) {
        await pause(Math.min(result.retryAfterMs || 1000, MAX_RETRY_WAIT_MS));
        try {
          result = await post(message);
        } catch (e) {
          result = {
            ok: false,
            status: 0,
            error: 'no-answer',
            detail: '',
            notSent: false,
            stop: null,
          };
        }
      }
      if (!result.ok) {
        log({
          event: 'send-failed',
          service: 'resend',
          status: result.status,
          error: result.error,
        });
      }
      const { retryAfterMs, ...answer } = result;
      return answer;
    },
  };
};

// ================ Which one ================ //

const PROVIDERS = {
  log: { label: 'log', create: createLogSender, keyName: null },
  resend: { label: 'Resend', create: createResendSender, keyName: 'RESEND_API_KEY' },
};

/**
 * What the email settings say, without any secret.
 */
const emailSettings = (env = process.env) => {
  const typed = clean(env.CAPESWAP_EMAIL_PROVIDER).toLowerCase();
  const provider = Object.prototype.hasOwnProperty.call(PROVIDERS, typed) ? typed : null;
  const keyName = provider ? PROVIDERS[provider].keyName : null;
  return {
    provider,
    providerLabel: provider ? PROVIDERS[provider].label : null,
    unknownProvider: !!typed && !provider,
    // true when the service needs no key, or its key is set
    keySet: !keyName || !!clean(env[keyName]),
    from: clean(env.CAPESWAP_EMAIL_FROM),
    postalAddress: clean(env.CAPESWAP_EMAIL_POSTAL_ADDRESS),
  };
};

/**
 * The sender, or null when no service is set. A real service also needs its key, the "from"
 * address and the postal address; the practice run needs none of them.
 *
 * @param {Object?} env
 * @param {Object?} options
 * @param {Function?} options.transport fetch, or a stand-in for tests
 * @param {Function?} options.pause waits a number of milliseconds (tests pass their own)
 * @returns {{ name, label, dryRun, send }|null}
 */
const createSender = (env = process.env, options = {}) => {
  const settings = emailSettings(env);
  if (!settings.provider) {
    return null;
  }
  const sender = PROVIDERS[settings.provider].create({ from: settings.from, env, ...options });
  if (!sender || (!sender.dryRun && (!settings.from || !settings.postalAddress))) {
    return null;
  }
  return sender;
};

module.exports = { createSender, emailSettings, resendRefusal, RESEND_URL, log };
