import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  OLD_TRUST_LOOK,
  withTrustSwitches,
} from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import { FactTagsDetails, TrustChips, TrustDetails } from './TrustChips';

// These tests check the look before Stage 3 (Trusted Seller badge, stars), which the trust
// switches can bring back
withTrustSwitches(OLD_TRUST_LOOK);

const { screen, fireEvent } = testingLibrary;

const listing = {
  id: { uuid: 'listing-1' },
  attributes: {
    state: 'published',
    price: { amount: 24000, currency: 'USD' },
    publicData: { inHand: true, boxNoFlaws: true, retailPrice: 23500 },
    metadata: { receipt: { status: 'approved', store: 'Sideshow', month: '2024-03' } },
  },
  images: [],
  currentStock: { attributes: { quantity: 1 } },
};
const trusted = { attributes: { profile: { metadata: { sellerStatus: 'trusted-seller' } } } };

describe('TrustChips (fix #18)', () => {
  it('shows at most 3 chips, in the owner’s order', () => {
    render(<TrustChips listing={listing} author={trusted} />, { messages });
    const list = screen.getByRole('list', { name: 'Trust highlights' });
    expect([...list.querySelectorAll('li')].map(li => li.textContent)).toEqual([
      'Trusted Seller',
      'In hand',
      'Box: no flaws',
    ]);
  });

  it('shows nothing when no chip applies', () => {
    const plain = {
      ...listing,
      attributes: { ...listing.attributes, publicData: {}, metadata: {} },
    };
    const { container } = render(<TrustChips listing={plain} />, { messages });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('TrustDetails (fix #18)', () => {
  it('opens and closes with its button', () => {
    render(
      <TrustDetails>
        <p>Smoke-free home</p>
      </TrustDetails>,
      { messages }
    );
    const button = screen.getByRole('button', { name: 'Trust details' });
    // No wide screen in the test: closed until opened, like on a phone
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('trust-details-body').className).toMatch(/bodyOpen/);
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('trust-details-body').className).toMatch(/bodyClosed/);
  });

  it('starts open on the seller’s own listing', () => {
    render(
      <TrustDetails openForSeller>
        <p>In hand is paused</p>
      </TrustDetails>,
      { messages }
    );
    expect(screen.getByRole('button', { name: 'Trust details' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('opens once the page knows it is the seller’s own listing', () => {
    // The page first draws like the server (nobody's listing), then learns it's the seller's
    const { rerender } = render(
      <TrustDetails openForSeller={false}>
        <p>In hand is paused</p>
      </TrustDetails>,
      { messages }
    );
    const button = screen.getByRole('button', { name: 'Trust details' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    rerender(
      <TrustDetails openForSeller>
        <p>In hand is paused</p>
      </TrustDetails>
    );
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Collector fact tags next to the price (22 features, 21)', () => {
  const withFacts = (publicData, metadata = {}) => ({
    ...listing,
    attributes: { ...listing.attributes, publicData, metadata },
  });
  const chipTexts = () =>
    [...screen.getByRole('list', { name: 'Trust highlights' }).querySelectorAll('li')].map(
      li => li.textContent
    );

  it('fills the room the trust chips leave, never more than 3 chips in all', () => {
    // One trust chip (In hand), so two fact tags fit
    const tagged = withFacts({
      inHand: true,
      factTags: ['key-issue', 'exclusive', 'chase', 'variant-cover'],
      keyIssueNote: '1st appearance of Venom',
    });
    render(
      <>
        <TrustChips listing={tagged} />
        <FactTagsDetails listing={tagged} />
      </>,
      { messages }
    );
    expect(chipTexts()).toEqual(['In hand', 'Key issue', 'Exclusive']);
    // The rest, and the note, are in Trust details
    expect(screen.getByText('Key issue: 1st appearance of Venom')).toBeInTheDocument();
    expect(screen.getByText('Collector facts')).toBeInTheDocument();
    expect(screen.getByText('Chase')).toBeInTheDocument();
    expect(screen.getByText('Variant cover')).toBeInTheDocument();
  });

  it('leaves the fact tags to Trust details when 3 trust chips are shown', () => {
    const tagged = {
      ...listing,
      attributes: {
        ...listing.attributes,
        publicData: { ...listing.attributes.publicData, factTags: ['retired'] },
      },
    };
    render(
      <>
        <TrustChips listing={tagged} author={trusted} />
        <FactTagsDetails listing={tagged} author={trusted} />
      </>,
      { messages }
    );
    expect(chipTexts()).toEqual(['Trusted Seller', 'In hand', 'Box: no flaws']);
    expect(screen.getByText('Retired')).toBeInTheDocument();
  });

  it('reads an older listing’s tags from its older fields', () => {
    render(<TrustChips listing={withFacts({ comicFeatures: ['key-issue', 'signed'] })} />, {
      messages,
    });
    expect(chipTexts()).toEqual(['Key issue']);
  });

  it('shows nothing while the feature is off, and nothing extra on a listing without tags', () => {
    const tagged = withFacts({ factTags: ['chase'], keyIssueNote: 'x' });
    const off = { capeswapFeatures22: { switches: { factTags: false } } };
    expect(
      render(
        <>
          <TrustChips listing={tagged} />
          <FactTagsDetails listing={tagged} />
        </>,
        { messages, initialState: off }
      ).container
    ).toBeEmptyDOMElement();
    expect(
      render(<FactTagsDetails listing={withFacts({ factTags: ['chase'] })} />, { messages })
        .container
    ).toBeEmptyDOMElement();
  });
});
