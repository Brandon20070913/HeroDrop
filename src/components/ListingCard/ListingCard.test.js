import React from 'react';
import '@testing-library/jest-dom';

import {
  getHostedConfiguration,
  renderWithProviders as render,
  withTrustSwitches,
} from '../../util/testHelpers';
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
      // in the order shown: tag, title, universe and condition, price, seller (fix #50)
      'HeroDrop.listingCard.newTag, listing1 title, Marvel · Like new, ListingCard.price, ListingCard.author'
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

    // An older graded listing still shows as graded (trust rebuild 2-1). The test words are the
    // message IDs; capeswapGrades.test.js checks the real words.
    expect(getByText('Marvel · HeroDrop.grades.graded')).toBeInTheDocument();
    expect(queryByText('HeroDrop.listingCard.newTag')).not.toBeInTheDocument();
  });

  it('shows the grading company and score of a graded item in place of the condition', () => {
    const listing = createListing(
      'listing1',
      {
        createdAt: new Date('2020-01-01T00:00:00.000Z'),
        publicData: {
          universe: 'marvel',
          condition: 'like-new',
          gradingCompany: 'cgc',
          gradeScore: '9.8',
        },
      },
      { author: createUser('user1') }
    );
    const { getByText, queryByText } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });

    // With the test words (message IDs only) the company name is unknown, so the label is
    // "Graded {score}"; capeswapGrades.test.js checks "CGC 9.8" with the real words
    expect(getByText('Marvel · HeroDrop.grades.gradedScoreOnly')).toBeInTheDocument();
    expect(queryByText('Marvel · Like new')).not.toBeInTheDocument();
  });

  it('leaves the meta line out when the listing has neither field', () => {
    const listing = createListing('listing1', {}, { author: createUser('user1') });
    const { container } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });

    expect(container.querySelector('.meta')).toBeNull();
    expect(container.querySelector('.newTag')).toBeNull();
  });

  it('has a heart next to the link, not inside it', () => {
    const listing = createListing(
      '11111111-1111-4111-8111-111111111111',
      { title: 'Red cape' },
      { author: createUser('user1') }
    );
    const { getByRole, getAllByRole } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
      messages: { 'HeroDrop.hearts.save': 'Save {title} to your hearts' },
    });

    const heart = getByRole('button', { name: 'Save Red cape to your hearts' });
    const link = getByRole('link');
    // A button inside a link is not allowed, and a click on it would open the listing
    expect(link).not.toContainElement(heart);
    expect(getAllByRole('link')).toHaveLength(1);
    // The photo and all the texts are still inside the link
    expect(link.querySelector('.photo')).not.toBeNull();
    expect(link.querySelector('.price')).not.toBeNull();
    expect(link.querySelector('.authorInfo')).not.toBeNull();
    // With the seller's name under the price, the heart is lifted to the price row
    expect(heart.parentElement).toHaveClass('heart', 'heartAboveSeller');
  });

  it('keeps the heart on the price row when the seller is not shown', () => {
    const listing = createListing(
      '11111111-1111-4111-8111-111111111111',
      {},
      { author: createUser('user1') }
    );
    const { getByRole } = render(
      <ListingCard listing={listing} intl={fakeIntl} showAuthorInfo={false} />,
      { config: getHeroDropConfig() }
    );

    const heart = getByRole('button');
    expect(heart.parentElement).toHaveClass('heart');
    expect(heart.parentElement).not.toHaveClass('heartAboveSeller');
  });

  it('shows a SOLD sticker in place of the NEW tag when told the listing sold', () => {
    const listing = createListing(
      '11111111-1111-4111-8111-111111111111',
      { createdAt: new Date(), publicData: { universe: 'marvel', condition: 'like-new' } },
      { author: createUser('user1') }
    );
    const { getByText, queryByText, getByRole } = render(
      <ListingCard listing={listing} intl={fakeIntl} isSold />,
      { config: getHeroDropConfig() }
    );

    expect(getByText('HeroDrop.favorites.soldTag')).toHaveClass('soldTag');
    expect(queryByText('HeroDrop.listingCard.newTag')).not.toBeInTheDocument();
    expect(getByRole('link')).toHaveAttribute(
      'aria-label',
      'HeroDrop.favorites.soldTag, 11111111-1111-4111-8111-111111111111 title, Marvel · Like new, ListingCard.price, ListingCard.author'
    );
  });

  it('says the Exact match sticker first in the card label, as it is shown (fix #50)', () => {
    const listing = createListing(
      'listing2',
      { createdAt: new Date(), publicData: { universe: 'marvel', condition: 'like-new' } },
      { author: createUser('user1') }
    );
    const { getByText, getByRole } = render(
      <ListingCard listing={listing} intl={fakeIntl} isExactMatch />,
      { config: getHeroDropConfig() }
    );

    expect(getByText('HeroDrop.exactItem.cardTag')).toHaveClass('exactTag');
    expect(getByRole('link')).toHaveAttribute(
      'aria-label',
      'HeroDrop.exactItem.cardTag, listing2 title, Marvel · Like new, ListingCard.price, ListingCard.author'
    );
  });

  // Round 2, fix 3: the home shelves ask for the "No image" tile; the search page keeps the
  // plain tinted tile
  it('shows the "No image" tile for a listing without a photo only when asked', () => {
    const listing = createListing('listing3', {}, { author: createUser('user1') });
    const plain = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });
    expect(plain.queryByText('ResponsiveImage.noImage')).toBeNull();
    plain.unmount();

    const asked = render(<ListingCard listing={listing} intl={fakeIntl} showNoImage />, {
      config: getHeroDropConfig(),
    });
    expect(asked.getByText('ResponsiveImage.noImage')).toBeInTheDocument();
  });

  describe("the seller's rank (RR-5)", () => {
    withTrustSwitches({ ranks: true });

    const renderCardOf = metadata => {
      const profile = { displayName: 'mintoncard', metadata };
      const listing = createListing('listing1', {}, { author: createUser('user1', { profile }) });
      return render(<ListingCard listing={listing} intl={fakeIntl} />, {
        config: getHeroDropConfig(),
      });
    };

    it('Hero and Legend: a tag after the name, before PREMIUM, and in the card label', () => {
      ['hero', 'legend'].forEach(level => {
        const { container, getByRole, unmount } = renderCardOf({ rank: { level }, premium: true });
        const line = container.querySelector('.authorInfo');
        expect(line.textContent).toBe(
          `ListingCard.author HeroDrop.rank.${level} HeroDrop.premium.badge`
        );
        expect(getByRole('link').getAttribute('aria-label')).toContain(
          `ListingCard.author, HeroDrop.rank.${level}, HeroDrop.premium.memberLabel`
        );
        unmount();
      });
    });

    it('Rookie or no saved rank: only the name', () => {
      [{ rank: { level: 'rookie' } }, {}].forEach(metadata => {
        const { container, getByRole, unmount } = renderCardOf(metadata);
        expect(container.querySelector('.authorInfo').textContent.trim()).toBe(
          'ListingCard.author'
        );
        expect(getByRole('link').getAttribute('aria-label')).not.toContain('rank');
        unmount();
      });
    });
  });

  it('CapeSwap: draws nothing for a collection item, which is never for sale', () => {
    const listing = createListing(
      'item1',
      { price: null, publicData: { listingType: 'capeswap-collection' } },
      { author: createUser('user1') }
    );
    const { container } = render(<ListingCard listing={listing} intl={fakeIntl} />, {
      config: getHeroDropConfig(),
    });
    expect(container).toBeEmptyDOMElement();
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
