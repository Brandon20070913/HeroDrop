import React from 'react';
import '@testing-library/jest-dom';

import { getHostedConfiguration, renderWithProviders as render } from '../../util/testHelpers';
import { createUser, createListing, fakeIntl } from '../../util/testData';

import { ListingCard } from './ListingCard';

const getConfig = () => {
  const hostedConfig = getHostedConfiguration();
  return {
    ...hostedConfig,
    listingTypes: {
      listingTypes: [
        {
          id: 'free-inquiry',
          label: 'Free inquiry',
          transactionProcess: {
            name: 'default-inquiry',
            alias: 'default-inquiry/release-1',
          },
          unitType: 'inquiry',
          defaultListingFields: {
            price: false,
          },
        },
      ],
    },
  };
};

// The Console listing fields the HeroDrop card reads
const getHeroDropConfig = () => {
  const hostedConfig = getHostedConfiguration();
  // The shape Console hands out. A field without a label is dropped by the config check.
  const enumField = (key, enumOptions) => ({
    key,
    label: key,
    scope: 'public',
    schemaType: 'enum',
    enumOptions,
    filterConfig: { indexForSearch: true },
    saveConfig: { required: false },
  });
  return {
    ...hostedConfig,
    listingFields: {
      listingFields: [
        enumField('universe', [{ option: 'marvel', label: 'Marvel' }]),
        enumField('condition', [
          { option: 'like-new', label: 'Like new' },
          { option: 'graded', label: 'Graded' },
        ]),
        enumField('grade', [{ option: 'grade-10', label: 'Graded 10' }]),
      ],
    },
  };
};

describe('ListingCard', () => {
  it('shows the universe and condition, the seller name and a NEW tag', () => {
    const listing = createListing(
      'listing1',
      { createdAt: new Date(), publicData: { universe: 'marvel', condition: 'like-new' } },
      { author: createUser('user1') }
    );
    const { getByText, getByRole } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });

    expect(getByText('Marvel · Like new')).toBeInTheDocument();
    expect(getByText('HeroDrop.listingCard.newTag')).toBeInTheDocument();
    // The whole card is one link, and its label says what is on the card
    expect(getByRole('link')).toHaveAttribute(
      'aria-label',
      'HeroDrop.listingCard.newTag, ListingCard.screenreader.label, Marvel · Like new, ListingCard.author'
    );
  });

  it('shows the grade in place of the condition, and no NEW tag on an older listing', () => {
    const listing = createListing(
      'listing1',
      {
        createdAt: new Date('2020-01-01T00:00:00.000Z'),
        publicData: { universe: 'marvel', condition: 'graded', grade: 'grade-10' },
      },
      { author: createUser('user1') }
    );
    const { getByText, queryByText } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });

    expect(getByText('Marvel · Graded 10')).toBeInTheDocument();
    expect(queryByText('HeroDrop.listingCard.newTag')).not.toBeInTheDocument();
  });

  it('leaves the meta line out when the listing has neither field', () => {
    const listing = createListing('listing1', {}, { author: createUser('user1') });
    const { container } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });

    expect(container.querySelector('.meta')).toBeNull();
    expect(container.querySelector('.newTag')).toBeNull();
  });

  it('matches snapshot', () => {
    // This is quite small component what comes to rendered HTML
    // For now, we rely on snapshot-testing.
    const listing = createListing('listing1', {}, { author: createUser('user1') });
    const tree = render(<ListingCard listing={listing} intl={fakeIntl} />);
    expect(tree.asFragment().firstChild).toMatchSnapshot();
  });

  it('matches snapshot without price', () => {
    const config = getConfig();
    const listing = createListing(
      'listing1',
      { publicData: { listingType: 'free-inquiry' } },
      { author: createUser('user1') }
    );
    const tree = render(<ListingCard listing={listing} intl={fakeIntl} />, { config });
    expect(tree.asFragment().firstChild).toMatchSnapshot();
  });
});
