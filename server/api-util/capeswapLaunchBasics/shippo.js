/**
 * CapeSwap launch basics, Build 5: asks Shippo where a parcel is.
 *
 * GET https://api.goshippo.com/tracks/<carrier>/<tracking number>, with the server's
 * SHIPPO_API_KEY ("ShippoToken" header). Only the answer's status is used: DELIVERED moves the
 * order on (deliveryWatch.js). The key is never logged, sent to the browser or saved.
 *
 * A test key (it starts "shippo_test_") also answers Shippo's pretend numbers, for example
 * carrier "shippo" and number "SHIPPO_DELIVERED"; the "Mark as shipped" form accepts those only
 * while the server has a test key.
 */
const SHIPPO_TRACKS_URL = 'https://api.goshippo.com/tracks/';
const KEY_SETTING = 'SHIPPO_API_KEY';
const TIMEOUT_MS = 10 * 1000;

/**
 * The server's Shippo key, or null.
 */
const shippoKeyOf = (env = process.env) => {
  const key = `${env[KEY_SETTING] == null ? '' : env[KEY_SETTING]}`.trim();
  return key === '' ? null : key;
};

/**
 * Is the server's Shippo key a test key?
 */
const isShippoTestKey = (env = process.env) => (shippoKeyOf(env) || '').startsWith('shippo_test_');

/**
 * @param {Object?} options
 * @param {Object?} options.env
 * @param {Function?} options.transport (url, options) => Promise<Response> (tests)
 * @returns {{ getTrack: Function }|null} null without a key
 */
const createShippo = ({ env = process.env, transport = (url, o) => fetch(url, o) } = {}) => {
  const key = shippoKeyOf(env);
  if (!key) {
    return null;
  }
  /**
   * @param {Object} params { carrier: Shippo's carrier name, number }
   * @returns {Promise<{ status: string, statusDate: string|null }>} status: UNKNOWN,
   *   PRE_TRANSIT, TRANSIT, DELIVERED, RETURNED or FAILURE
   */
  const getTrack = async ({ carrier, number }) => {
    const url = `${SHIPPO_TRACKS_URL}${encodeURIComponent(carrier)}/${encodeURIComponent(number)}`;
    const res = await transport(url, {
      method: 'GET',
      headers: { Authorization: `ShippoToken ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res || !res.ok) {
      const error = new Error('Shippo did not answer');
      error.status = res?.status || null;
      throw error;
    }
    const body = await res.json();
    const tracking = body?.tracking_status || {};
    return {
      status: typeof tracking.status === 'string' ? tracking.status : 'UNKNOWN',
      statusDate: typeof tracking.status_date === 'string' ? tracking.status_date : null,
    };
  };
  return { getTrack };
};

module.exports = { createShippo, shippoKeyOf, isShippoTestKey, KEY_SETTING };
