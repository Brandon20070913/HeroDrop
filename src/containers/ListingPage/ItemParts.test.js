import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { createUser } from '../../util/testData';
import en from '../../translations/en.json';
import trustConfig from '../../config/configCapeSwapTrust';
import {
  renderWithProviders as render,
  testingLibrary,
  OLD_TRUST_LOOK,
  withTrustSwitches,
} from '../../util/testHelpers';

import {
  ItemBreadcrumb,
  ItemChips,
  ItemDetails,
  ItemInfoTile,
  ItemPrice,
  ItemSellerCard,
  TILE_CHAT,
  TILE_GUARANTEE,
} from './ItemParts';

// The grand opening offer as it is on the site, with a last day far away so these tests
// do not expire.
jest.mock('../../config/heroDropPromo', () => ({
  on: true,
  code: 'GRANDOPENING',
  percentOff: 10,
  maxDiscountInCents: 2500,
  endDate: '2999-12-31',
  timeZone: 'America/Los_Angeles',
}));

const { screen, within } = testingLibrary;
const { Money } = sdkTypes;

describe('ItemBreadcrumb', () => {
  it('links every step before the title to its search', () => {
    render(
      <ItemBreadcrumb
        categoryPath={[{ id: 'comics', name: 'Comics', search: { pub_categoryLevel1: 'comics' } }]}
        universe={{
          label: 'Marvel',
          search: { pub_categoryLevel1: 'comics', pub_universe: 'marvel' },
        }}
        title="A test comic"
      />
    );

    const nav = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    const steps = within(nav).getAllByRole('listitem');
    expect(steps.map(step => step.textContent)).toEqual([
      'HeroDrop.browse.home',
      'Comics',
      'Marvel',
      'A test comic',
    ]);

    expect(within(nav).getByRole('link', { name: 'HeroDrop.browse.home' })).toHaveAttribute(
      'href',
      '/'
    );
    expect(within(nav).getByRole('link', { name: 'Comics' })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics'
    );
    expect(within(nav).getByRole('link', { name: 'Marvel' })).toHaveAttribute(
      'href',
      '/s?pub_categoryLevel1=comics&pub_universe=marvel'
    );

    // The title is where the visitor is: it is not a link
    expect(within(nav).queryByRole('link', { name: 'A test comic' })).not.toBeInTheDocument();
    expect(steps[3]).toHaveAttribute('aria-current', 'page');
  });

  it('is just Home and the title when the listing has no category and no universe', () => {
    render(<ItemBreadcrumb title="A test comic" />);
    const nav = screen.getByRole('navigation', { name: 'HeroDrop.browse.breadcrumbLabel' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(2);
    expect(within(nav).getAllByRole('link')).toHaveLength(1);
  });
});

describe('ItemChips', () => {
  it('shows the chips in order, the universe one in red', () => {
    render(
      <ItemChips
        chips={[
          { key: 'universe', label: 'Marvel', isRed: true },
          { key: 'category', label: 'Comics' },
          { key: 'condition', label: 'Graded 9.8' },
        ]}
      />
    );
    const chips = screen.getAllByRole('listitem');
    expect(chips.map(chip => chip.textContent)).toEqual(['Marvel', 'Comics', 'Graded 9.8']);
    expect(chips[0]).toHaveClass('chipRed');
    expect(chips[1]).not.toHaveClass('chipRed');
  });

  it('shows nothing when there are no chips', () => {
    const { container } = render(<ItemChips chips={[]} />);
    expect(container.querySelector('ul')).not.toBeInTheDocument();
  });
});

describe('ItemPrice', () => {
  const validListingTypes = [
    { listingType: 'sell-new-products', defaultListingFields: { price: true } },
    { listingType: 'no-price', defaultListingFields: { price: false } },
  ];
  const props = {
    price: new Money(14900, 'USD'),
    publicData: { listingType: 'sell-new-products' },
    validListingTypes,
    marketplaceCurrency: 'USD',
  };

  it('shows the label and the price, and no promo note by default', () => {
    render(<ItemPrice {...props} />);
    expect(screen.getByText('HeroDrop.item.buyNowLabel')).toBeInTheDocument();
    expect(screen.getByText('$149')).toBeInTheDocument();
    expect(screen.queryByText(/HeroDrop\.promo\.item\.withCode/)).not.toBeInTheDocument();
    expect(screen.queryByText(/GRANDOPENING/)).not.toBeInTheDocument();
  });

  it('keeps the cents when the price has them', () => {
    render(<ItemPrice {...props} price={new Money(14950, 'USD')} />);
    expect(screen.getByText('$149.50')).toBeInTheDocument();
  });

  describe('with the grand opening offer on', () => {
    const withCode = {
      'HeroDrop.promo.item.withCode': '{price} with code {code} on your first order',
    };
    const note = container => container.querySelector('[class*="promoNote"]');

    it('shows what the buyer would pay with the code, under the price', () => {
      const { container } = render(
        <ItemPrice {...props} price={new Money(15000, 'USD')} showPromoNote />,
        { messages: withCode }
      );

      expect(screen.getByText('$150')).toBeInTheDocument();
      expect(note(container)).toHaveTextContent(
        '$135.00 with code GRANDOPENING on your first order'
      );
    });

    it('takes 10% off, to the cent', () => {
      const { container } = render(<ItemPrice {...props} showPromoNote />, { messages: withCode });
      // $149.00 less $14.90
      expect(note(container)).toHaveTextContent('$134.10 with code GRANDOPENING');
    });

    it('never takes more than $25 off', () => {
      const { container } = render(
        <ItemPrice {...props} price={new Money(50000, 'USD')} showPromoNote />,
        { messages: withCode }
      );
      expect(note(container)).toHaveTextContent('$475.00 with code GRANDOPENING');
    });

    it('shows two amounts and nothing else: no crossed-out price, no "you save"', () => {
      const { container } = render(<ItemPrice {...props} showPromoNote />, { messages: withCode });

      expect(container.textContent.match(/\$/g)).toHaveLength(2);
      expect(container.querySelector('s, del, strike')).toBeNull();
    });

    // User friction Q6: the code never takes off more than CapeSwap's fee, and an invited
    // seller's fee is 5% while their reward runs, so the line shows what checkout takes off
    describe('on an item from a seller with an invite reward (5% fee)', () => {
      const seller = {
        id: { uuid: 'seller-1' },
        type: 'user',
        attributes: {
          profile: {
            metadata: {
              capeswapFeeBreak: { until: new Date(Date.now() + 30 * 86400000).toISOString() },
            },
          },
        },
      };

      it('takes off at most the 5% fee: $150 → $142.50', () => {
        const { container } = render(
          <ItemPrice {...props} author={seller} price={new Money(15000, 'USD')} showPromoNote />,
          { messages: withCode }
        );
        expect(note(container)).toHaveTextContent('$142.50 with code GRANDOPENING');
      });

      it('takes the full 10% while the invite reward is switched off', () => {
        const { container } = render(
          <ItemPrice {...props} author={seller} price={new Money(15000, 'USD')} showPromoNote />,
          {
            messages: withCode,
            initialState: { capeswapFeatures22: { switches: { sellerInvites: false } } },
          }
        );
        expect(note(container)).toHaveTextContent('$135.00 with code GRANDOPENING');
      });
    });

    it('shows no line when the code would take nothing off', () => {
      // 10% of one cent rounds to nothing
      const { container } = render(
        <ItemPrice {...props} price={new Money(1, 'USD')} showPromoNote />,
        { messages: withCode }
      );
      expect(note(container)).toBeNull();
    });
  });

  it('shows nothing without a price, in another currency, or when the listing type hides prices', () => {
    const { container, rerender } = render(<ItemPrice {...props} price={null} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ItemPrice {...props} price={new Money(14900, 'EUR')} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ItemPrice {...props} publicData={{ listingType: 'no-price' }} />);
    expect(container).toBeEmptyDOMElement();

    const severalPrices = {
      listingType: 'sell-new-products',
      priceVariationsEnabled: true,
      priceVariants: [{ name: 'a' }, { name: 'b' }],
    };
    rerender(<ItemPrice {...props} publicData={severalPrices} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ItemInfoTile', () => {
  it('shows its text next to a drawing that screen readers skip', () => {
    const { container } = render(
      <>
        <ItemInfoTile icon={TILE_GUARANTEE}>Guarantee text</ItemInfoTile>
        <ItemInfoTile icon={TILE_CHAT}>Chat text</ItemInfoTile>
      </>
    );
    expect(screen.getByText('Guarantee text')).toBeInTheDocument();
    expect(screen.getByText('Chat text')).toBeInTheDocument();
    const drawings = container.querySelectorAll('svg');
    expect(drawings).toHaveLength(2);
    drawings.forEach(svg => expect(svg).toHaveAttribute('aria-hidden', 'true'));
  });
});

describe('ItemSellerCard', () => {
  it('links the name and "View shop" to the profile page, with no way to contact the seller', () => {
    const author = createUser('seller-1');
    author.attributes.profile.displayName = 'brickbay';
    render(<ItemSellerCard author={author} />);

    const links = screen.getAllByRole('link');
    expect(links.map(link => link.textContent)).toEqual(['@brickbay', 'HeroDrop.item.viewShop']);
    links.forEach(link => expect(link).toHaveAttribute('href', '/u/seller-1'));

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/contact/i)).not.toBeInTheDocument();
  });

  it('writes a name with spaces as it is', () => {
    const author = createUser('seller-2');
    author.attributes.profile.displayName = 'Jamie L';
    render(<ItemSellerCard author={author} />);
    expect(screen.getByRole('link', { name: 'Jamie L' })).toBeInTheDocument();
  });

  it('has no links for a banned or deleted seller', () => {
    // The API sends a banned user without their profile
    const author = { ...createUser('seller-3'), attributes: { banned: true, deleted: false } };
    render(<ItemSellerCard author={author} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('UserDisplayName.banned')).toBeInTheDocument();
  });

  it('shows nothing without a seller', () => {
    const { container } = render(<ItemSellerCard author={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('Follow a seller (FOLLOW_SELLERS on)', () => {
    const SELLER = '00000000-0000-4000-8000-0000000000c1';
    const followsOn = { capeswapBuying: { switches: { followSellers: true } } };

    it('puts a Follow button next to the seller name', () => {
      const author = createUser(SELLER);
      author.attributes.profile.displayName = 'brickbay';
      render(<ItemSellerCard author={author} />, { initialState: followsOn, messages: en });

      const button = screen.getByRole('button', { name: 'Follow @brickbay' });
      // In the same row as the name
      expect(button.closest('div').parentElement).toContainElement(
        screen.getByRole('link', { name: '@brickbay' })
      );
      // Still no way to contact the seller
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.queryByText(/contact/i)).not.toBeInTheDocument();
    });

    it('has no Follow button for a banned or deleted seller', () => {
      const author = { ...createUser(SELLER), attributes: { banned: true, deleted: false } };
      render(<ItemSellerCard author={author} />, { initialState: followsOn, messages: en });
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('before Stage 3 (switches off)', () => {
    withTrustSwitches(OLD_TRUST_LOOK);

    it('shows the Trusted Seller badge at 20px after the name of a seller the owner marked', () => {
      const author = createUser('seller-4');
      author.attributes.profile.displayName = 'vaultkid';
      author.attributes.profile.metadata = { sellerStatus: 'trusted-seller' };
      author.attributes.profile.publicData = { badgeStyle: 'kitbash' };
      render(<ItemSellerCard author={author} />);

      const badge = screen.getByRole('img', { name: 'HeroDrop.badge.trustedSellerAlt' });
      expect(badge).toHaveAttribute('src', 'badge-jet.svg');
      expect(badge).toHaveAttribute('width', '20');
      expect(screen.getByText('HeroDrop.badge.trustedSeller')).toBeInTheDocument();
      // The badge comes right after the name, in the same row; CapeSwap: with its explanation
      const row = badge.closest('div');
      expect(row.textContent).toBe('@vaultkidHeroDrop.badge.explain');
      expect(within(row).getByRole('tooltip')).toHaveTextContent('HeroDrop.badge.explain');
    });
  });

  describe('saved stars, before Stage 3 (switches off)', () => {
    withTrustSwitches(OLD_TRUST_LOOK);

    it('CapeSwap: shows the rating the site saved for the seller', () => {
      const author = createUser('seller-6');
      author.attributes.profile.metadata = { sellerRating: { average: 4.86, count: 38 } };
      render(<ItemSellerCard author={author} />, {
        messages: {
          'HeroDrop.profile.stats.rating':
            '★ {average} ({count, plural, one {# rating} other {# ratings}})',
        },
      });
      expect(screen.getByText('★ 4.9 (38 ratings)')).toBeInTheDocument();
    });
  });

  describe('stars, before Stage 3 (switches off)', () => {
    withTrustSwitches(OLD_TRUST_LOOK);

    it('CapeSwap: says "No ratings yet" when the seller has none', async () => {
      const author = createUser('seller-7');
      render(<ItemSellerCard author={author} />);
      expect(await screen.findByText('HeroDrop.profile.reviews.none')).toBeInTheDocument();
    });
  });

  describe('without the 1-5 card', () => {
    withTrustSwitches({ sellerCard: false });

    it('trust rebuild 3-1: shows "% positive" from the saved numbers, never stars', () => {
      const author = createUser('seller-8');
      author.attributes.profile.metadata = {
        sellerRating: { average: 4.86, count: 38 },
        sellerTrust: { sales: 30, positivePercent: 96, positiveOf: 20, badges: {} },
      };
      render(<ItemSellerCard author={author} />, {
        messages: { 'HeroDrop.profile.stats.positive': '{percent}% positive' },
      });
      expect(screen.getByText('96% positive')).toBeInTheDocument();
      expect(screen.queryByText(/★/)).toBeNull();
    });
  });

  it('shows no badge and no "Trusted Seller" line for a seller who is not marked', () => {
    const author = createUser('seller-5');
    author.attributes.profile.publicData = { sellerStatus: 'trusted-seller' };
    render(<ItemSellerCard author={author} />);

    expect(screen.queryByRole('img', { name: 'HeroDrop.badge.trustedSellerAlt' })).toBeNull();
    expect(screen.queryByText('HeroDrop.badge.trustedSeller')).toBeNull();
  });

  // Trust rebuild 6-3: the rank frame around the seller's photo, as on the profile
  describe('rank frame', () => {
    withTrustSwitches({ ranks: true });

    it('a Hero seller has the Hero frame; a Rookie has none', () => {
      const hero = createUser('seller-9');
      hero.attributes.profile.metadata = {
        rank: { level: 'hero', seller: 'hero', buyer: 'rookie' },
      };
      const { unmount } = render(<ItemSellerCard author={hero} />);
      expect(screen.getByText('HeroDrop.rank.frameLabel')).toBeInTheDocument();
      unmount();

      const rookie = createUser('seller-10');
      rookie.attributes.profile.metadata = { rank: { level: 'rookie' } };
      render(<ItemSellerCard author={rookie} />);
      expect(screen.queryByText('HeroDrop.rank.frameLabel')).toBeNull();
    });
  });
});

describe('ItemDetails', () => {
  const details = [
    { key: 'category', label: 'Category', value: 'Comics' },
    { key: 'universe', label: 'Universe', value: 'Marvel' },
  ];

  it('shows the description and the details as label and value pairs', () => {
    const { container } = render(
      <ItemDetails heading="Item details" description="A test description." details={details} />
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Item details' })).toBeInTheDocument();
    expect(screen.getByText('A test description.')).toBeInTheDocument();

    const labels = Array.from(container.querySelectorAll('dt')).map(dt => dt.textContent);
    const values = Array.from(container.querySelectorAll('dd')).map(dd => dd.textContent);
    expect(labels).toEqual(['Category', 'Universe']);
    expect(values).toEqual(['Comics', 'Marvel']);
  });

  it('works with only a description or only details', () => {
    const { container, rerender } = render(
      <ItemDetails heading="Item details" description="A test description." details={[]} />
    );
    expect(container.querySelector('dl')).not.toBeInTheDocument();

    rerender(<ItemDetails heading="Item details" description="" details={details} />);
    expect(container.querySelector('p')).not.toBeInTheDocument();
    expect(container.querySelectorAll('dt')).toHaveLength(2);
  });

  it('shows nothing when there is neither', () => {
    const { container } = render(<ItemDetails heading="Item details" description="  " />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Trust rebuild 1-5: the seller card on the listing page', () => {
  withTrustSwitches({ sellerCard: true, sellerBadges: true });

  const sellerWith = (id, sellerTrust) => {
    const author = createUser(id);
    author.attributes.profile.displayName = 'CollectorCave';
    author.attributes.createdAt = new Date(Date.UTC(2027, 1, 3));
    if (sellerTrust) {
      author.attributes.profile.metadata = { sellerTrust };
    }
    return author;
  };
  const trust = {
    sales: 48,
    positivePercent: 98,
    positiveOf: 20,
    reviewCount: 24,
    shipDays: 1,
    claims90: 0,
    newSeller: false,
    badges: {
      'truth-teller': { earned: true },
      'id-verified': { earned: true },
      speedster: { earned: false, have: 2, need: 1, note: 'slow' },
    },
  };

  it('name, member since, "View shop", the badges with their meaning and the four numbers', () => {
    render(<ItemSellerCard author={sellerWith('seller-20', trust)} />, { messages: en });

    expect(screen.getByRole('link', { name: '@CollectorCave' })).toHaveAttribute(
      'href',
      '/u/seller-20'
    );
    expect(screen.getByRole('link', { name: 'View shop' })).toHaveAttribute('href', '/u/seller-20');
    expect(screen.getByText('Member since Feb 2027')).toBeInTheDocument();

    expect(screen.getByText('Truth Teller')).toBeInTheDocument();
    expect(screen.getByText('Accurate descriptions')).toBeInTheDocument();
    expect(screen.getByText('Secret Identity: Verified')).toBeInTheDocument();
    expect(screen.queryByText('Speedster')).not.toBeInTheDocument();

    const numbers = within(screen.getByRole('list', { name: 'Seller numbers' }))
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(numbers).toEqual([
      '48sales',
      '98%positive (last 20)',
      '1 dayavg. to ship',
      '0claims in 90 days',
    ]);
    // No stars, and no Guarantee note for a seller with badges
    expect(screen.queryByText(/★/)).toBeNull();
    expect(screen.queryByText(/covered by the CapeSwap Guarantee/)).toBeNull();
  });

  it('a seller with no badges: the "New seller" label and the Guarantee note', () => {
    const fresh = {
      sales: 1,
      positivePercent: null,
      positiveOf: 0,
      shipDays: null,
      claims90: 0,
      newSeller: true,
      badges: {},
    };
    render(<ItemSellerCard author={sellerWith('seller-21', fresh)} />, { messages: en });
    expect(screen.getByText('New seller')).toBeInTheDocument();
    expect(screen.getByText(/covered by the CapeSwap Guarantee/)).toBeInTheDocument();
    const numbers = within(screen.getByRole('list', { name: 'Seller numbers' }))
      .getAllByRole('listitem')
      .map(li => li.textContent);
    expect(numbers[0]).toBe('1sale');
    expect(numbers[1]).toMatch(/^–/);
    expect(numbers[2]).toMatch(/^–/);
  });

  it('nothing saved for the seller yet: no numbers, no made-up badges, only the Guarantee', () => {
    render(<ItemSellerCard author={sellerWith('seller-22', null)} />, { messages: en });
    expect(screen.getByRole('link', { name: 'View shop' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Seller numbers' })).toBeNull();
    expect(screen.queryByText('New seller')).toBeNull();
    expect(screen.getByText(/covered by the CapeSwap Guarantee/)).toBeInTheDocument();
  });

  it('switched off: the card as before, without badges or numbers', () => {
    const before = trustConfig.switches.sellerCard;
    trustConfig.switches.sellerCard = false;
    try {
      render(<ItemSellerCard author={sellerWith('seller-23', trust)} />, { messages: en });
      expect(screen.queryByRole('list', { name: 'Seller numbers' })).toBeNull();
      expect(screen.queryByText('Truth Teller')).toBeNull();
      expect(screen.getByText('98% positive')).toBeInTheDocument();
    } finally {
      trustConfig.switches.sellerCard = before;
    }
  });
});
