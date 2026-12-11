import React from 'react';
import '@testing-library/jest-dom';

import { createListing, createUser, fakeIntl } from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  OLD_TRUST_LOOK,
  withTrustSwitches,
} from '../../util/testHelpers';

import { ListingCard } from '../ListingCard/ListingCard';
import UserBadges from './UserBadges';

// These tests check the look before Stage 3 (Trusted Seller badge, stars), which the trust
// switches can bring back
withTrustSwitches(OLD_TRUST_LOOK);

// Premium is switched on for these tests, whichever way the real switch stands.
jest.mock('../../config/configHeroDropPremium', () => ({
  __esModule: true,
  default: { premiumOn: true, memberMetadataKey: 'premium', pagePath: '/premium' },
}));

const { screen } = testingLibrary;

// In tests every text is shown as its own key, and a drawing as its file name
const BADGE_ALT = 'HeroDrop.badge.trustedSellerAlt';
const PREMIUM_TEXT = 'HeroDrop.premium.badge';

const seller = (profile = {}) =>
  createUser('seller', { profile: { displayName: 'vaultkid', abbreviatedName: 'VK', ...profile } });
const trusted = { sellerStatus: 'trusted-seller' };

describe('UserBadges', () => {
  it('shows nothing at all for a user with no badge', () => {
    const { container } = render(<UserBadges user={seller()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows nothing without a user', () => {
    const { container } = render(<UserBadges user={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the Trusted Seller badge with its alt text, cape drawing by default', () => {
    render(<UserBadges user={seller({ metadata: trusted })} />);

    const badge = screen.getByRole('img', { name: BADGE_ALT });
    expect(badge).toHaveAttribute('src', 'badge-cape.svg');
    expect(screen.queryByText(PREMIUM_TEXT)).toBeNull();
  });

  it("shows the drawing that goes with the seller's badge style", () => {
    render(
      <UserBadges user={seller({ metadata: trusted, publicData: { badgeStyle: 'ninja' } })} />
    );
    expect(screen.getByRole('img', { name: BADGE_ALT })).toHaveAttribute('src', 'badge-ninja.svg');
  });

  it.each([['card', 15], ['inbox', 16], ['item', 20], ['title', 32]])(
    'draws the badge at the size for "%s": %ipx',
    (size, pixels) => {
      render(<UserBadges user={seller({ metadata: trusted })} size={size} />);

      const badge = screen.getByRole('img', { name: BADGE_ALT });
      expect(badge).toHaveAttribute('width', `${pixels}`);
      expect(badge).toHaveAttribute('height', `${pixels}`);
    }
  );

  it('CapeSwap: explains the badge on hover or tap where it is big enough to press', () => {
    render(<UserBadges user={seller({ metadata: trusted })} size="title" />);

    const button = screen.getByRole('button', { name: BADGE_ALT });
    const tip = screen.getByRole('tooltip');
    expect(tip).toHaveTextContent('HeroDrop.badge.explain');
    expect(button).toHaveAttribute('aria-describedby', tip.id);
  });

  it('CapeSwap: explains the small badge on cards with its title', () => {
    render(<UserBadges user={seller({ metadata: trusted })} size="card" />);
    expect(screen.getByRole('img', { name: BADGE_ALT })).toHaveAttribute(
      'title',
      'HeroDrop.badge.explain'
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the PREMIUM sticker for a member, next to the badge when they have both', () => {
    const { rerender } = render(<UserBadges user={seller({ metadata: { premium: true } })} />);
    expect(screen.getByText(PREMIUM_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();

    rerender(<UserBadges user={seller({ metadata: { ...trusted, premium: true } })} />);
    expect(screen.getByRole('img', { name: BADGE_ALT })).toBeInTheDocument();
    expect(screen.getByText(PREMIUM_TEXT)).toBeInTheDocument();
  });

  it('leaves the PREMIUM sticker out where it is not wanted, and while Premium is off', () => {
    const member = seller({ metadata: { premium: true } });

    const { container, rerender } = render(<UserBadges user={member} showPremium={false} />);
    expect(container).toBeEmptyDOMElement();

    rerender(
      <UserBadges
        user={member}
        premiumConfig={{ premiumOn: false, memberMetadataKey: 'premium' }}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('does not take the word of anything a user can write themselves', () => {
    const { container } = render(
      <UserBadges
        user={seller({ publicData: { premium: true, sellerStatus: 'trusted-seller' } })}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ListingCard with a seller who has badges', () => {
  const listingBy = author => createListing('listing1', {}, { author });

  it("puts the badge and the sticker after the name, and names them in the card's label", () => {
    const author = seller({ metadata: { ...trusted, premium: true } });
    render(<ListingCard listing={listingBy(author)} intl={fakeIntl} />);

    const badge = screen.getByAltText(BADGE_ALT);
    expect(badge).toHaveAttribute('width', '15');
    const line = badge.closest('div');
    // a space between the name and the sticker, so checkers read them as two words (fix #50)
    expect(line.textContent).toBe(`ListingCard.author ${PREMIUM_TEXT}`);
    expect(screen.getByRole('link').getAttribute('aria-label')).toMatch(
      /ListingCard\.author, HeroDrop\.premium\.memberLabel, HeroDrop\.badge\.trustedSeller$/
    );
  });

  it('has neither for a seller who is not marked', () => {
    render(<ListingCard listing={listingBy(seller())} intl={fakeIntl} />);

    expect(screen.queryByAltText(BADGE_ALT)).toBeNull();
    expect(screen.queryByText(PREMIUM_TEXT)).toBeNull();
    expect(screen.getByRole('link').getAttribute('aria-label')).toMatch(/ListingCard\.author$/);
  });
});
