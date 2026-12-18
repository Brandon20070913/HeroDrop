/**
 * Error logging for the Sharetribe Web Template's server. Can be used to
 * strap on an external error logging service like Sentry
 * or just plain printing errors to the log.
 *
 * CapeSwap: every error is printed as ONE short line, easy to read in Render's log and easy to
 * find with the word "server-error":
 *
 *   [server-error] time=2026-12-18T06:01:02.003Z code=local-api-request-failed name=Error
 *     status=429 statusText="Too Many Requests" message="Request failed with status code 429"
 *     request="GET /v1/api/current_user/show" route=/api/initiate-privileged
 *     apiErrors=[{"status":429,"code":"too-many-requests","title":"Too many requests"}]
 *     data={...} stack="at fetchIsGoldBuyer (server/api-util/heroDropGold.js:40:11) < ..."
 *
 * (all on one line). The whole error object is never printed: an error from the Sharetribe
 * SDK (Axios) carries the request it made, with the user's "Authorization: Bearer ..." token,
 * and its cookies. Only the parts above are taken from it, and values whose names look secret
 * (authorization, cookie, token, password, secret, key, email) are replaced by [redacted].
 * Query strings, headers, bodies and responses are never printed.
 */

const Sentry = require('@sentry/node');

const ENV = process.env.REACT_APP_ENV;
const SENTRY_DSN = process.env.REACT_APP_SENTRY_DSN;
const VERBOSE = process.env.VERBOSE === 'true';
const DEV = process.env.REACT_APP_ENV === 'development';

const ingoreErrorsMap = {
  ['AxiosError: Network Error']: true,
};

const pickSelectedErrors = (ignored, entry) => {
  const [key, value] = entry;
  return value === true ? [...ignored, key] : ignored;
};

// Initialize Sentry ~ the way their suggested approach using instrument.js would have done it.
if (SENTRY_DSN) {
  const ignoreErrors = Object.entries(ingoreErrorsMap).reduce(pickSelectedErrors, []);

  // Configure the Sentry client. As is, this catches unhandled
  // exceptions from starting the server etc. but does not catch the
  // ones thrown from Express.js middleware functions. For those
  // an error handler has to be added to the Express app.
  Sentry.init({ dsn: SENTRY_DSN, environment: ENV, ignoreErrors });
}

// ================ Keeping secrets out of the log ================ //

// A value whose name contains one of these is never printed
const SECRET_NAME = /authorization|cookie|token|password|passwd|secret|key|email|session|credential|signature/i;
const REDACTED = '[redacted]';

// Secret-looking text inside a message or a value
const SECRET_PATTERNS = [
  // "Authorization: Bearer abc...", "Bearer abc..."
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 [redacted]'],
  // Stripe, Shippo, Anthropic and similar keys: sk_live_..., pk_test_..., rk_..., whsec_..., shippo_test_...
  [/\b(sk|pk|rk|whsec|shippo|sk-ant)[_-][A-Za-z0-9_-]{8,}/g, '[redacted-key]'],
  // Email addresses
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  // Long runs of digits (card numbers and the like), with or without spaces or dashes
  [/\b\d(?:[ -]?\d){12,18}\b/g, '[number]'],
  // Long tokens: 40 or more token characters in a row (a UUID, with its dashes, stays readable)
  // (no "/" either, so long paths stay readable)
  [/[A-Za-z0-9_+=]{40,}(?:\.[A-Za-z0-9_+=-]{8,}){0,2}/g, '[redacted]'],
];

const MAX_TEXT = 300;
const MAX_DATA = 600;
const MAX_LINE = 2500;

/**
 * Text with secret-looking parts replaced, cut to a sensible length.
 *
 * @param {*} value
 * @param {number?} max
 * @returns {string}
 */
const cleanText = (value, max = MAX_TEXT) => {
  const text = SECRET_PATTERNS.reduce(
    (t, [pattern, replacement]) => t.replace(pattern, replacement),
    `${value == null ? '' : value}`
  ).replace(/\s+/g, ' ');
  return text.length > max ? `${text.slice(0, max)}...` : text;
};

/**
 * A copy of a value that is safe to print: values with secret-looking names are replaced, text
 * is cleaned, and deep or long structures are cut short. Never changes the value itself.
 *
 * @param {*} value
 * @returns {*}
 */
const redact = (value, depth = 0, seen = new WeakSet()) => {
  if (value == null || typeof value === 'boolean' || typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    return cleanText(value, 200);
  }
  if (typeof value !== 'object') {
    return `[${typeof value}]`;
  }
  if (seen.has(value)) {
    return '[circular]';
  }
  if (depth >= 4) {
    return Array.isArray(value) ? '[array]' : '[object]';
  }
  seen.add(value);
  if (Array.isArray(value)) {
    const items = value.slice(0, 10).map(item => redact(item, depth + 1, seen));
    return value.length > 10 ? [...items, `...${value.length - 10} more`] : items;
  }
  // A Sharetribe id (UUID) prints as its plain string
  if (value.uuid && typeof value.uuid === 'string' && Object.keys(value).length <= 2) {
    return value.uuid;
  }
  return Object.keys(value)
    .slice(0, 30)
    .reduce(
      (safe, name) => ({
        ...safe,
        [name]: SECRET_NAME.test(name) ? REDACTED : redact(value[name], depth + 1, seen),
      }),
      {}
    );
};

// ================ The parts of an error worth printing ================ //

const responseAPIErrors = error => {
  if (!error) {
    return [];
  }
  // SDK / Axios errors attach Marketplace API errors under data.errors
  if (error?.data?.errors) {
    return error.data.errors;
  }
  // Axios errors that weren't turned into SDK errors
  if (error?.response?.data?.errors) {
    return error.response.data.errors;
  }
  // storableError() plain objects use apiErrors
  if (error.apiErrors) {
    return error.apiErrors;
  }
  return [];
};

const responseApiErrorInfo = err =>
  (Array.isArray(responseAPIErrors(err)) ? responseAPIErrors(err) : []).map(e => ({
    status: e?.status,
    code: e?.code,
    meta: e?.meta,
    details: e?.details,
  }));

// For the log line: status, code and title of each Marketplace API error, nothing else
const apiErrorCodes = err =>
  (Array.isArray(responseAPIErrors(err)) ? responseAPIErrors(err) : []).slice(0, 5).map(e => ({
    status: e?.status,
    code: e?.code ? cleanText(e.code, 80) : undefined,
    title: e?.title ? cleanText(e.title, 120) : undefined,
  }));

// A path without its query string or fragment, and without the scheme and host
const pathOnly = url => {
  if (typeof url !== 'string' || !url) {
    return null;
  }
  const withoutQuery = url.split(/[?#]/)[0];
  const withoutOrigin = withoutQuery.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, '');
  return cleanText(withoutOrigin || '/', 200);
};

/**
 * The request the error was about, as "METHOD /path" (no query, headers or body), or null.
 */
const requestLine = e => {
  const config = e?.config && typeof e.config === 'object' ? e.config : null;
  const request = e?.request && typeof e.request === 'object' ? e.request : null;
  const method = `${config?.method || request?.method || ''}`.toUpperCase();
  let path = null;
  if (config?.url) {
    const base = typeof config.baseURL === 'string' ? config.baseURL.replace(/\/$/, '') : '';
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(config.url) ? config.url : `${base}${config.url}`;
    path = pathOnly(url);
  } else if (typeof request?.path === 'string') {
    path = pathOnly(request.path);
  }
  if (!method && !path) {
    return null;
  }
  return [method, path].filter(Boolean).join(' ');
};

const statusOf = e => e?.status ?? e?.response?.status ?? e?.statusCode ?? null;
const statusTextOf = e => e?.statusText ?? e?.response?.statusText ?? null;

// The first few lines of the stack, short paths, joined into one line
const shortStack = (e, frames = 3) => {
  if (typeof e?.stack !== 'string') {
    return null;
  }
  const cwd = process.cwd();
  const lines = e.stack
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('at '))
    .slice(0, frames)
    .map(line =>
      line
        .split(`${cwd}/`)
        .join('')
        .replace(/\(file:\/\//, '(')
    );
  return lines.length > 0 ? cleanText(lines.join(' < '), 600) : null;
};

const quoted = value => JSON.stringify(value);

/**
 * The one log line for an error. Exported for tests.
 *
 * @param {*} e the error (an Error, an SDK/Axios error, or a plain object)
 * @param {string?} code what failed, e.g. 'server-side-render-failed'
 * @param {*} data more details (printed with secret-looking values replaced)
 * @param {Object?} options { route, status, now }
 * @returns {string}
 */
const formatError = (e, code, data, options = {}) => {
  const { route, status: forcedStatus, now = new Date() } = options;
  const status = forcedStatus ?? statusOf(e);
  const statusText = statusTextOf(e);
  const apiErrors = apiErrorCodes(e);
  const request = requestLine(e);
  const stack = shortStack(e);
  const name = e?.name || (e instanceof Error ? 'Error' : typeof e);
  const message = typeof e === 'string' ? e : e?.message;

  const parts = [
    `time=${now.toISOString()}`,
    code ? `code=${cleanText(code, 80).replace(/\s/g, '_')}` : null,
    `name=${cleanText(name, 60).replace(/\s/g, '_')}`,
    status != null ? `status=${cleanText(status, 10)}` : null,
    statusText ? `statusText=${quoted(cleanText(statusText, 60))}` : null,
    message ? `message=${quoted(cleanText(message))}` : null,
    request ? `request=${quoted(request)}` : null,
    route ? `route=${pathOnly(`${route}`)}` : null,
    apiErrors.length > 0 ? `apiErrors=${JSON.stringify(apiErrors)}` : null,
    data != null ? `data=${cleanText(JSON.stringify(redact(data)), MAX_DATA)}` : null,
    stack ? `stack=${quoted(stack)}` : null,
  ].filter(Boolean);
  const line = `[server-error] ${parts.join(' ')}`;
  return line.length > MAX_LINE ? `${line.slice(0, MAX_LINE)}...` : line;
};

/**
 * The route of an Express request, without its query string: for the log line.
 */
const routeOf = req => {
  if (!req) {
    return null;
  }
  return pathOnly(req.originalUrl || req.url || '');
};

/**
 * Sentry truncates nested plain objects in extra.__serialized__ (normalizeDepth),
 * which turns apiErrors into useless "[Object]" strings. Always capture a real Error.
 */
const toCapturableError = e => {
  if (e instanceof Error) {
    return e;
  }
  const err = new Error(e?.message || 'Unknown error');
  err.name = e?.name || 'Error';
  if (e?.status != null) {
    err.status = e.status;
  }
  if (e?.statusText != null) {
    err.statusText = e.statusText;
  }
  return err;
};

/**
 * Returns a Sentry error handler in case
 * Sentry client is set up.
 *
 * CapeSwap: after it (or alone, without Sentry), an error handler that prints the one log line
 * with the route and status, and answers with the status the error carries (500 by default).
 * Express's own handler would print the whole stack of every error.
 *
 * @param {Object} app the Express app
 * @param {Object?} options { errorPage500 } the page sent for a 500
 */
exports.setupExpressErrorHandler = (app, options = {}) => {
  if (SENTRY_DSN) {
    Sentry.setupExpressErrorHandler(app);
  }
  const { errorPage500 } = options;
  // Express knows an error handler by its 4 arguments: keep all four.
  app.use((err, req, res, next) => {
    const raw = err?.status || err?.statusCode;
    const status = Number.isInteger(raw) && raw >= 400 && raw < 600 ? raw : 500;
    // eslint-disable-next-line no-console
    console.error(formatError(err, 'express-error', undefined, { route: routeOf(req), status }));
    if (res.headersSent) {
      // Too late for an answer: let Express close the connection
      return next(err);
    }
    if (status >= 500 && errorPage500) {
      return res.status(status).send(errorPage500);
    }
    return res
      .status(status)
      .type('text/plain')
      .send(require('http').STATUS_CODES[status] || 'Error');
  });
};

/**
 * Logs a error. If Sentry client is set up
 * passes the error to that. Otherwise prints
 * the error to `console.error`.
 *
 * @param {Error} e Error that occurred
 * @param {String} code Error code
 * @param {Object} data Additional data to be sent to Sentry
 * @param {Object} [options]
 * @param {boolean} [options.skipSentry] If true, skip Sentry and only log to stdout
 * @param {string} [options.route] the address of the request (its query is never printed)
 */
exports.error = (e, code, data, options = {}) => {
  const { skipSentry = false, route } = options;
  if (SENTRY_DSN && !skipSentry) {
    const extra = { ...redact(data), apiErrorData: responseApiErrorInfo(e) };

    Sentry.withScope(scope => {
      scope.setTag('code', code);
      Object.keys(extra).forEach(key => {
        scope.setExtra(key, extra[key]);
      });
      Sentry.captureException(toCapturableError(e));
    });
  }
  // Let's log always to stdout: one short line, never the whole error object
  console.error(formatError(e, code, data, { route }));
};

exports.devLogger = (...args) => {
  if (DEV && VERBOSE) {
    console.log(...args); // eslint-disable-line no-console
  }
};

exports.formatError = formatError;
exports.redact = redact;
exports.routeOf = routeOf;
