import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import BoostTrust from './BoostTrust';

const switches = {
  careBadges: true,
  boxMap: true,
  stickerCheck: true,
  editionGuard: true,
  retailCheck: true,
  receiptOnFile: true,
  protector: true,
  returnFingerprint: false,
};

const listing = {
  id: { uuid: '00000000-0000-0000-0000-000000000001' },
  type: 'listing',
  attributes: {
    title: 'Statue',
    state: 'published',
    price: { amount: 5000, currency: 'USD' },
    publicData: {
      categoryLevel1: 'statues',
      box: 'no-box',
      retailPrice: 23500,
      editionNumber: 12,
      editionSize: 500,
    },
    metadata: {},
  },
  images: [],
};

describe('BoostTrust (fix #28)', () => {
  it('shows the trust level and links to what is missing', () => {
    const { getByText, getByRole } = render(<BoostTrust listing={listing} listingFields={[]} />, {
      initialState: { capeswapFirsts: { switches, familyMode: false } },
      messages,
    });
    // care, edition, retail, receipt, protector: edition and retail are in
    expect(getByText('Trust level 2 of 5')).toBeInTheDocument();
    const bar = getByRole('progressbar', { name: 'Trust level 2 of 5' });
    expect(bar).toHaveAttribute('aria-valuenow', '2');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
    expect(getByRole('link', { name: 'Care details' })).toHaveAttribute(
      'href',
      '/l/statue/00000000-0000-0000-0000-000000000001/edit/care'
    );
    expect(getByRole('link', { name: 'Original receipt' })).toBeInTheDocument();
    expect(getByRole('link', { name: 'Offer a protector' })).toBeInTheDocument();
  });

  it('draws nothing when every trust feature is off', () => {
    const { container } = render(<BoostTrust listing={listing} listingFields={[]} />, {
      initialState: {
        capeswapFirsts: {
          switches: Object.keys(switches).reduce((all, id) => ({ ...all, [id]: false }), {}),
          familyMode: false,
        },
      },
      messages,
    });
    expect(container).toBeEmptyDOMElement();
  });
});
