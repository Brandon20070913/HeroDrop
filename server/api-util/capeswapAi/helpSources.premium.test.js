/**
 * User friction Q8: what the help assistant reads about CapeSwap Premium. The settings files are
 * changed for each test and put back after, so the tests don't depend on how the switches stand.
 */
const premium = require('../../../src/config/configHeroDropPremium');
const gold = require('../../../src/config/configHeroDropGold');
const { siteSources } = require('./helpSources');

const saved = {
  premiumOn: premium.premiumOn,
  firstLookEmailOn: premium.firstLookEmailOn,
  rewardsOn: premium.rewardsOn,
  goldOn: gold.goldOn,
};

afterEach(() => {
  premium.premiumOn = saved.premiumOn;
  premium.firstLookEmailOn = saved.firstLookEmailOn;
  premium.rewardsOn = saved.rewardsOn;
  gold.goldOn = saved.goldOn;
});

const premiumText = () => siteSources().find(s => s.id === 'premium')?.text || '';

describe("help assistant: the Premium page's words", () => {
  it("doesn't name the members' email while it isn't sent", () => {
    premium.premiumOn = true;
    premium.firstLookEmailOn = false;
    premium.rewardsOn = false;
    expect(premiumText()).toMatch(/PREMIUM tag/);
    expect(premiumText()).not.toMatch(/email with new listings/);
  });

  it('names it once the switch is on', () => {
    premium.premiumOn = true;
    premium.firstLookEmailOn = true;
    expect(premiumText()).toMatch(/email with new listings/);
  });

  it('says "a paid membership" while Gold is on, as the Premium page does', () => {
    premium.premiumOn = true;
    gold.goldOn = true;
    expect(premiumText()).toMatch(/^A paid membership/);
    expect(premiumText()).not.toMatch(/One paid membership/);

    gold.goldOn = false;
    expect(premiumText()).toMatch(/^One paid membership/);
  });
});
