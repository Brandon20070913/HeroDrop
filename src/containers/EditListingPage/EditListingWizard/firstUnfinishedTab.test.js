import { types as sdkTypes } from '../../../util/sdkLoader';
import {
  RESUME_DRAFT_PARAM,
  RESUME_DRAFT_SEARCH,
  asksToResumeDraft,
  parse,
} from '../../../util/urlHelpers';

import { firstUnfinishedTab } from './EditListingWizard';

const { Money } = sdkTypes;

// User friction X8: "Finish listing" on a draft opened the Photos step, whatever was missing.
// The form now opens the first step that isn't done yet.

const config = { listing: { listingTypes: [], listingFields: [] } };
const tabs = ['pricing-and-stock', 'delivery', 'style'];

const draft = ({ price = null, publicData = {} } = {}) => ({
  id: { uuid: 'draft-1' },
  type: 'ownListing',
  attributes: { title: 'Xmen', price, publicData, privateData: {} },
  images: [],
});

describe('firstUnfinishedTab()', () => {
  it('is the first step when nothing is done', () => {
    expect(firstUnfinishedTab(tabs, draft(), config)).toEqual('pricing-and-stock');
  });

  it('skips the steps that are done', () => {
    const priced = draft({ price: new Money(5000, 'USD') });
    expect(firstUnfinishedTab(tabs, priced, config)).toEqual('delivery');

    const shipped = draft({ price: new Money(5000, 'USD'), publicData: { shippingEnabled: true } });
    expect(firstUnfinishedTab(tabs, shipped, config)).toEqual('style');
  });

  it('is the last step when every step is done', () => {
    const done = draft({
      price: new Money(5000, 'USD'),
      publicData: { shippingEnabled: true, cardStyle: 'white-black' },
    });
    expect(firstUnfinishedTab(tabs, done, config)).toEqual('style');
  });
});

describe('the resume part of the address', () => {
  it('is "?resume=1"', () => {
    expect(RESUME_DRAFT_PARAM).toEqual('resume');
    expect(RESUME_DRAFT_SEARCH).toEqual('?resume=1');
  });

  // The page reads its address with parse(), which turns "1" into the number 1
  it('is recognized after the page reads its address', () => {
    expect(asksToResumeDraft(parse(RESUME_DRAFT_SEARCH))).toBe(true);
    expect(asksToResumeDraft(parse('?resume=1&other=x'))).toBe(true);
    expect(asksToResumeDraft(parse(''))).toBe(false);
    expect(asksToResumeDraft(parse('?resume=0'))).toBe(false);
    expect(asksToResumeDraft(undefined)).toBe(false);
  });
});
