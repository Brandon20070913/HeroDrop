// Launch basics, Build 3: "ID checked" goes to sellers who finished their Stripe payout setup
const { isPayoutSetupFinished } = require('../../../src/util/capeswapSellerBadgesCore');
const { createStripeIdentity } = require('../capeswapSellerStats/stripeIdentity');
const { siteSources } = require('../capeswapAi/helpSources');

const FINISHED = {
  details_submitted: true,
  payouts_enabled: true,
  requirements: {
    currently_due: [],
    past_due: [],
    pending_verification: [],
    disabled_reason: null,
  },
};

const withEnv = async (value, fn) => {
  const before = process.env.LAUNCH_ID_CHECKED_ENABLED;
  if (value === undefined) {
    delete process.env.LAUNCH_ID_CHECKED_ENABLED;
  } else {
    process.env.LAUNCH_ID_CHECKED_ENABLED = value;
  }
  try {
    return await fn();
  } finally {
    if (before === undefined) {
      delete process.env.LAUNCH_ID_CHECKED_ENABLED;
    } else {
      process.env.LAUNCH_ID_CHECKED_ENABLED = before;
    }
  }
};

const stripeAnswering = account =>
  createStripeIdentity({
    key: 'rk_test_abcdefgh12345678',
    transport: async () => ({ ok: true, json: async () => account }),
  });

describe('Launch basics, Build 3: finished payout setup', () => {
  it('is finished only when Stripe has everything and payouts are on', () => {
    expect(isPayoutSetupFinished(FINISHED)).toBe(true);
    expect(isPayoutSetupFinished({ ...FINISHED, details_submitted: false })).toBe(false);
    expect(isPayoutSetupFinished({ ...FINISHED, payouts_enabled: false })).toBe(false);
    const due = field => ({ ...FINISHED, requirements: { ...FINISHED.requirements, ...field } });
    expect(isPayoutSetupFinished(due({ currently_due: ['external_account'] }))).toBe(false);
    expect(isPayoutSetupFinished(due({ past_due: ['individual.ssn_last_4'] }))).toBe(false);
    expect(
      isPayoutSetupFinished(due({ pending_verification: ['individual.verification.document'] }))
    ).toBe(false);
    expect(isPayoutSetupFinished(due({ disabled_reason: 'requirements.past_due' }))).toBe(false);
    expect(isPayoutSetupFinished(null)).toBe(false);
  });

  it('asks Stripe by the payout setup rule while Build 3 is on, by the older rule while off', async () => {
    // Payout setup finished, but Stripe's identity status for the person is still "pending"
    const account = { ...FINISHED, individual: { verification: { status: 'pending' } } };
    await withEnv('true', async () => {
      expect(await stripeAnswering(account).isVerified('acct_1TestAccount')).toBe(true);
      expect(
        await stripeAnswering({ ...FINISHED, payouts_enabled: false }).isVerified(
          'acct_1TestAccount'
        )
      ).toBe(false);
    });
    await withEnv(undefined, async () => {
      expect(await stripeAnswering(account).isVerified('acct_1TestAccount')).toBe(false);
    });
  });

  it('explains the badge to the help assistant with the same name and sentence', async () => {
    const badgeText = () => siteSources().find(s => s.id === 'seller-badges')?.text || '';
    await withEnv('true', async () => {
      expect(badgeText()).toContain(
        'ID checked: This seller confirmed their identity with our payment partner.'
      );
      expect(badgeText()).not.toMatch(/Secret Identity|ID verified|Stripe/);
    });
    await withEnv(undefined, async () => {
      // Still "ID checked" while Build 3 is off, with the longer rule and no meaning line
      expect(badgeText()).toContain(
        'ID checked: Identity confirmed through Stripe, the payment company that pays sellers.'
      );
      expect(badgeText()).not.toMatch(/Secret Identity|verified/i);
    });
  });
});
