/**
 * CapeSwap labels, Build 1: the server's only door to the label company (Shippo).
 *
 * - The key comes from SHIPPO_API_TOKEN and is sent only to https://api.goshippo.com, in the
 *   "Authorization: ShippoToken <key>" header. It is never logged, returned, saved or sent to
 *   the browser, and errors never carry it.
 * - Only a TEST key works: making the client with a live key ("shippo_live_") or anything that
 *   isn't a test key throws, before any call. A label answer that says it isn't a test label
 *   is refused too.
 * - With an account id (Build 6) every call is made for that seller's own hidden account
 *   (the SHIPPO-ACCOUNT-ID header).
 *
 * Every failure is a LabelError with a short code the rest of the code turns into a message:
 *   no-key, live-key-refused, not-a-test-key: the key setting
 *   key-rejected: the label company refused the key (401/403)
 *     (but a 401/403 while making or setting up a seller's account is "refused": it says the
 *     account isn't allowed, not that the key is bad, so it never switches labels off)
 *   busy: too many calls (429)
 *   no-answer: no answer in time, a network failure or a 5xx
 *   refused: any other refusal (4xx)
 *   not-test: an answer that isn't from test mode
 */
const configLabels = require('../../../src/config/configCapeSwapLabels');
const { keyOf, keyStatus } = require('./settings');

const API_ORIGIN = 'https://api.goshippo.com';
// The API version the code was written against (Shippo's API reference, December 2026)
const API_VERSION = '2018-02-08';

class LabelError extends Error {
  constructor(code, { status = null, details = null } = {}) {
    super(`CapeSwap labels: ${code}`);
    this.name = 'LabelError';
    this.code = code;
    this.status = status;
    // The label company's own message codes, for the code only (never shown, never logged)
    this.details = details;
  }
}

const KEY_PROBLEMS = { missing: 'no-key', live: 'live-key-refused', 'not-test': 'not-a-test-key' };

const errorCodeOf = status => {
  if (status === 401 || status === 403) {
    return 'key-rejected';
  }
  if (status === 429) {
    return 'busy';
  }
  if (status === 408 || status >= 500) {
    return 'no-answer';
  }
  return 'refused';
};

const queryOf = query => {
  const pairs = Object.entries(query || {}).filter(([, v]) => v != null && v !== '');
  return pairs.length
    ? `?${pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';
};

/**
 * @param {Object?} options
 * @param {Object?} options.env the server's settings (tests)
 * @param {Function?} options.transport (url, options) => Promise<Response> (tests)
 * @param {string?} options.accountId a seller's hidden account (Build 6)
 * @param {Function?} options.onKeyRejected called when the label company refuses the key
 * @returns {Object} the calls below
 * @throws {LabelError} when the key is missing, live or not a test key
 */
const createShippo = ({
  env = process.env,
  transport = (url, o) => fetch(url, o),
  accountId = null,
  onKeyRejected = null,
} = {}) => {
  const status = keyStatus(env);
  if (status !== 'ok') {
    throw new LabelError(KEY_PROBLEMS[status] || 'not-a-test-key');
  }
  const key = keyOf(env);
  const timeoutMs = (configLabels.timeoutSeconds || 20) * 1000;

  const call = async (
    method,
    path,
    { body = null, query = null, forAccount = accountId, accountSetup = false } = {}
  ) => {
    const headers = {
      Authorization: `ShippoToken ${key}`,
      Accept: 'application/json',
      'SHIPPO-API-VERSION': API_VERSION,
    };
    if (body) {
      headers['Content-Type'] = 'application/json';
    }
    if (forAccount) {
      headers['SHIPPO-ACCOUNT-ID'] = forAccount;
    }
    let res;
    try {
      res = await transport(`${API_ORIGIN}${path}${queryOf(query)}`, {
        method,
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new LabelError('no-answer');
    }
    if (!res || !res.ok) {
      const plainCode = errorCodeOf(res?.status || 0);
      // Making or setting up a seller account: a 401/403 means that isn't allowed, not that the
      // key is bad (staging, December 15, 2026: the key worked, the account was refused)
      const code = accountSetup && plainCode === 'key-rejected' ? 'refused' : plainCode;
      if (code === 'key-rejected' && typeof onKeyRejected === 'function') {
        onKeyRejected();
      }
      let details = null;
      try {
        details = await res.json();
      } catch (e) {
        details = null;
      }
      throw new LabelError(code, { status: res?.status || null, details });
    }
    try {
      return await res.json();
    } catch (e) {
      throw new LabelError('no-answer', { status: res.status });
    }
  };

  // Every answer about a shipment or a label must come from test mode (belt and braces: the
  // key is already a test key)
  const mustBeTest = answer => {
    if (answer && answer.test === false) {
      throw new LabelError('not-test');
    }
    return answer;
  };

  return {
    /**
     * Any call: method, path (e.g. '/shipments/'), { body, query }. The builds below use it.
     */
    request: call,

    /**
     * A cheap read that proves the key works (the setup check). Throws key-rejected if not.
     */
    checkKey: () => call('GET', '/carrier_accounts/', { query: { results: 1 }, forAccount: null }),

    /**
     * Build 2: checks a US address. Answers the label company's address object, with
     * validation_results: { is_valid, messages }.
     */
    validateAddress: address =>
      call('POST', '/addresses/', {
        body: { ...address, country: 'US', validate: true },
        forAccount: null,
      }),

    /**
     * Build 3: the account's carrier accounts for one carrier ('usps', 'ups').
     */
    carrierAccounts: carrier =>
      call('GET', '/carrier_accounts/', { query: { carrier, results: 50 } }).then(answer =>
        Array.isArray(answer?.results) ? answer.results : []
      ),

    /**
     * Build 3: makes a shipment and answers it with its rates (async false: the rates come back
     * in the same answer).
     */
    createShipment: shipment =>
      call('POST', '/shipments/', { body: { ...shipment, async: false } }).then(mustBeTest),

    getShipment: shipmentId => call('GET', `/shipments/${encodeURIComponent(shipmentId)}`),

    getRate: rateId => call('GET', `/rates/${encodeURIComponent(rateId)}`).then(mustBeTest),

    /**
     * Build 3: buys the label for a rate (the label company calls a bought label a
     * "transaction").
     */
    buyLabel: ({ rateId, metadata }) =>
      call('POST', '/transactions/', {
        body: {
          rate: rateId,
          label_file_type: configLabels.labelFileType,
          async: false,
          ...(metadata ? { metadata } : {}),
        },
      }).then(mustBeTest),

    /**
     * Build 3: a bought label again, with a fresh short-lived link to its file.
     */
    getLabel: labelId => call('GET', `/transactions/${encodeURIComponent(labelId)}`),

    /**
     * Seller pays: cancels a bought label that wasn't used (the label company calls it a
     * refund; the label can't be used after it). Answers { object_id, status }.
     */
    requestRefund: labelId =>
      call('POST', '/refunds/', { body: { transaction: labelId, async: false } }).then(mustBeTest),

    /**
     * Seller pays: where a cancelled label's refund is (QUEUED, PENDING, SUCCESS or ERROR).
     */
    getRefund: refundId => call('GET', `/refunds/${encodeURIComponent(refundId)}`).then(mustBeTest),

    /**
     * Build 6: makes a hidden label account for one seller, under CapeSwap's platform account
     * (the label company calls it a "managed account"). Answers its object_id.
     */
    createManagedAccount: ({ email, firstName, lastName, companyName }) =>
      call('POST', '/shippo-accounts', {
        body: {
          email,
          first_name: firstName,
          last_name: lastName,
          company_name: companyName,
        },
        forAccount: null,
        accountSetup: true,
      }),

    /**
     * Build 6: adds a carrier ('usps', 'ups') to this client's seller account, with the label
     * company's own carrier contract.
     */
    registerCarrier: carrier =>
      call('POST', '/carrier_accounts/register/new', {
        body: { carrier, parameters: {} },
        accountSetup: true,
      }),

    /**
     * Build 5: a tracking number's latest status ('shippo' is the label company's test carrier).
     */
    getTrack: (carrier, number) =>
      call('GET', `/tracks/${encodeURIComponent(carrier)}/${encodeURIComponent(number)}`),

    /**
     * Build 5: asks the label company to send tracking updates for a number to CapeSwap's
     * tracking address, with a note saying which order it is. Answers the latest status.
     * packageDetails (protection suite): also the weight the carrier measured, where it gives
     * one (UPS).
     */
    registerTrack: ({ carrier, number, metadata, packageDetails = false }) =>
      call('POST', '/tracks/', {
        body: {
          carrier,
          tracking_number: number,
          ...(metadata ? { metadata } : {}),
          ...(packageDetails ? { include_package_details: true } : {}),
        },
      }),

    /**
     * Build 3: the label file itself, from getLabel's short-lived link. The key is NOT sent
     * with it (the link isn't the label company's API).
     *
     * @returns {Promise<{ contentType: string, bytes: Buffer }>}
     */
    fetchLabelFile: async url => {
      if (typeof url !== 'string' || !url.startsWith('https://')) {
        throw new LabelError('refused');
      }
      let res;
      try {
        res = await transport(url, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        throw new LabelError('no-answer');
      }
      if (!res || !res.ok) {
        throw new LabelError(errorCodeOf(res?.status || 0), { status: res?.status || null });
      }
      const contentType = (res.headers?.get && res.headers.get('content-type')) || '';
      const bytes = Buffer.from(await res.arrayBuffer());
      return { contentType, bytes };
    },
  };
};

module.exports = { createShippo, LabelError, API_ORIGIN, API_VERSION };
