/**
 * CapeSwap email sender, for emails that are not about an order (the cart reminder).
 *
 * Sharetribe sends the order emails itself. Anything else needs an outside email service,
 * and none is connected yet: the owner picks one first. Until then createSender() answers
 * null and nothing is sent.
 *
 *   CAPESWAP_EMAIL_PROVIDER   which service sends. Today the only value is "log": a practice
 *                             run that sends nothing and writes what it would have sent
 *                             (counts only) to the server log.
 *   CAPESWAP_EMAIL_FROM       the sender, e.g. CapeSwap <hello@capeswap.com>
 *   CAPESWAP_EMAIL_POSTAL_ADDRESS   the postal address printed at the bottom of every
 *                             marketing email (the law asks for one)
 *
 * To connect a real service: add it to PROVIDERS below. A provider is a function that gets
 * { from, env } and answers { name, dryRun: false, send(message) }, where message is
 * { to, subject, text, html, headers } and send answers a promise of { ok }.
 */
const log = entry => {
  console.log(`[capeswap-email] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// A practice run: nothing leaves the server. The log never holds an address or a name.
const createLogSender = () => ({
  name: 'log',
  dryRun: true,
  send: async message => {
    log({ event: 'would-send', subjectLength: `${message?.subject || ''}`.length });
    return { ok: true, dryRun: true };
  },
});

const PROVIDERS = {
  log: createLogSender,
};

const clean = value => (typeof value === 'string' ? value.trim() : '');

/**
 * What the email settings say, without any secret.
 */
const emailSettings = (env = process.env) => {
  const provider = clean(env.CAPESWAP_EMAIL_PROVIDER).toLowerCase();
  return {
    provider: PROVIDERS[provider] ? provider : null,
    unknownProvider: !!provider && !PROVIDERS[provider],
    from: clean(env.CAPESWAP_EMAIL_FROM),
    postalAddress: clean(env.CAPESWAP_EMAIL_POSTAL_ADDRESS),
  };
};

/**
 * The sender, or null when no service is set. A real service also needs the "from" address
 * and the postal address; the practice run needs neither.
 *
 * @param {Object?} env
 * @returns {{ name, dryRun, send }|null}
 */
const createSender = (env = process.env) => {
  const settings = emailSettings(env);
  if (!settings.provider) {
    return null;
  }
  const sender = PROVIDERS[settings.provider]({ from: settings.from, env });
  if (!sender.dryRun && (!settings.from || !settings.postalAddress)) {
    return null;
  }
  return sender;
};

module.exports = { createSender, emailSettings, log };
