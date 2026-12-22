/**
 * CapeSwap protection suite: the Stripe calls behind the evidence pack, as plain HTTPS. They use
 * their own restricted key (PROTECT_DISPUTES_STRIPE_KEY: "write" on Disputes and Files, nothing
 * else). The key is only put in the request to Stripe, never logged.
 *
 *   uploadEvidenceFile   one PDF, for a dispute
 *   updateDispute        saves the evidence on the dispute. submit: false keeps it as a draft;
 *                        submit: true sends it to the bank, once and for good.
 */
const suite = require('../../../src/config/configProtectionSuite');

const API = 'https://api.stripe.com/v1/';
const FILES = 'https://files.stripe.com/v1/files';
const VERSION = '2024-06-20';
const DISPUTE_ID = /^(dp|du)_[A-Za-z0-9]{8,64}$/;
const FILE_ID = /^file_[A-Za-z0-9]{8,64}$/;
const TIMEOUT_MS = 60 * 1000;

/** The key, or null when it is missing or isn't a Stripe secret or restricted key. */
const disputesKeyOf = (env = process.env) => {
  const key = `${env[suite.chargeback.stripeKeySetting] || ''}`.trim();
  return /^(rk|sk)_(test|live)_[A-Za-z0-9]+$/.test(key) ? key : null;
};

const answerOf = async res => {
  if (!res.ok) {
    let code = null;
    try {
      code = (await res.json())?.error?.code || null;
    } catch (e) {
      code = null;
    }
    const error = new Error(`Stripe answered ${res.status}`);
    error.status = res.status;
    error.code = code;
    throw error;
  }
  return res.json();
};

const headersOf = key => ({ Authorization: `Bearer ${key}`, 'Stripe-Version': VERSION });

const uploadEvidenceFile = async ({ key, name, bytes, transport = fetch }) => {
  const form = new FormData();
  form.append('purpose', 'dispute_evidence');
  form.append('file', new Blob([bytes], { type: 'application/pdf' }), `${name}.pdf`);
  const file = await answerOf(
    await transport(FILES, {
      method: 'POST',
      headers: headersOf(key),
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  );
  if (!FILE_ID.test(`${file?.id}`)) {
    throw new Error('Stripe answered without a file');
  }
  return file.id;
};

const updateDispute = async ({ key, disputeId, evidence, submit, transport = fetch }) => {
  if (!DISPUTE_ID.test(`${disputeId}`)) {
    throw new Error('bad-dispute');
  }
  const form = new URLSearchParams();
  Object.entries(evidence).forEach(([name, value]) => form.append(`evidence[${name}]`, value));
  // Always said: Stripe's own default sends it to the bank
  form.append('submit', submit === true ? 'true' : 'false');
  const dispute = await answerOf(
    await transport(`${API}disputes/${disputeId}`, {
      method: 'POST',
      headers: { ...headersOf(key), 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  );
  return { status: dispute?.status || null };
};

module.exports = { disputesKeyOf, uploadEvidenceFile, updateDispute };
