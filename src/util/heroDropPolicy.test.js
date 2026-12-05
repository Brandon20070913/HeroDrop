import {
  arePolicyLinksOn,
  getPolicyLinkProps,
  getPolicyPageId,
  POLICY_FEES,
  POLICY_RETURNS,
  POLICY_SHIPPING,
} from './heroDropPolicy';

// The real settings are swapped for these, so the tests pass whichever way the real switch
// stands. They are what a function uses when it gets no settings of its own.
jest.mock('../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: { linksOn: true, pages: { fees: 'fees-from-settings' } },
}));

const pages = { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' };
const on = { linksOn: true, pages };
const off = { linksOn: false, pages };

describe('heroDropPolicy', () => {
  it('knows whether the links are switched on', () => {
    expect(arePolicyLinksOn(on)).toBe(true);
    expect(arePolicyLinksOn(off)).toBe(false);
    expect(arePolicyLinksOn({ linksOn: 'true', pages })).toBe(false);
    expect(arePolicyLinksOn({})).toBe(false);
    expect(arePolicyLinksOn(null)).toBe(false);
  });

  it('uses the settings file when it gets no settings of its own', () => {
    expect(arePolicyLinksOn()).toBe(true);
    expect(getPolicyPageId(POLICY_FEES)).toBe('fees-from-settings');
    expect(getPolicyPageId(POLICY_SHIPPING)).toBe(null);
    expect(getPolicyLinkProps(POLICY_FEES)).toEqual({
      name: 'CMSPage',
      params: { pageId: 'fees-from-settings' },
    });
  });

  it('gives each page its Console ID while the links are on', () => {
    expect(getPolicyPageId(POLICY_FEES, on)).toBe('fees');
    expect(getPolicyPageId(POLICY_SHIPPING, on)).toBe('shipping');
    expect(getPolicyPageId(POLICY_RETURNS, on)).toBe('returns-and-refunds');
  });

  it('gives no page while the links are off', () => {
    expect(getPolicyPageId(POLICY_FEES, off)).toBe(null);
    expect(getPolicyLinkProps(POLICY_RETURNS, off)).toBe(null);
  });

  it('gives no page for an ID that is missing or could not be a page ID', () => {
    expect(getPolicyPageId('other', on)).toBe(null);
    expect(getPolicyPageId(POLICY_FEES, { linksOn: true, pages: { fees: '' } })).toBe(null);
    expect(getPolicyPageId(POLICY_FEES, { linksOn: true, pages: { fees: '/p/fees' } })).toBe(null);
    expect(getPolicyPageId(POLICY_FEES, { linksOn: true, pages: { fees: 'Fees Page' } })).toBe(
      null
    );
    expect(getPolicyPageId(POLICY_FEES, { linksOn: true })).toBe(null);
  });

  it('gives a link the route and the page ID', () => {
    expect(getPolicyLinkProps(POLICY_RETURNS, on)).toEqual({
      name: 'CMSPage',
      params: { pageId: 'returns-and-refunds' },
    });
  });
});
