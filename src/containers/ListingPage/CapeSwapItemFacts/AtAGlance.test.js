import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { useAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';

import AtAGlance from './AtAGlance';

jest.mock('../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor } = testingLibrary;
const { Money, UUID } = sdkTypes;

// A $650 item that ships for $12, from a seller who ships within 2 days and takes no
// change-of-mind returns
const listing = {
  id: new UUID('listing-1'),
  attributes: {
    title: 'CGC 9.8 Amazing Spider-Man 300',
    price: new Money(65000, 'USD'),
    publicData: {
      shippingEnabled: true,
      shippingPriceInSubunitsOneItem: 1200,
      shipsInternationally: 'no',
    },
  },
  author: {
    id: new UUID('seller-1'),
    attributes: { profile: { publicData: { capeswapShop: { shipDays: 2, returns: false } } } },
  },
};

const lineIds = container =>
  Array.from(container.querySelectorAll('li')).map(li => li.getAttribute('data-line'));

describe('Shipping and returns at a glance', () => {
  it('shows the plain lines from the settings when the AI wording is not available', async () => {
    useAiFeatures.mockReturnValue({ atAGlance: true });
    postJson.mockResolvedValue({ ok: false, error: 'off' });
    const { container } = render(<AtAGlance listing={listing} />);
    expect(screen.getByText('HeroDrop.atAGlance.title')).toBeInTheDocument();
    expect(lineIds(container)).toEqual([
      'ship',
      'signature',
      'international',
      'returns',
      'returnShipping',
      'guarantee',
    ]);
    expect(screen.getByText('HeroDrop.atAGlance.ship.paid')).toBeInTheDocument();
    // Fix #22: who pays return shipping, on every listing, never sent to the AI
    expect(screen.getByText('HeroDrop.atAGlance.returnShipping')).toBeInTheDocument();
    // Ships to my country (22 features, 12): the line comes from the listing's "Ships to"
    expect(screen.getByText('HeroDrop.shipsTo.glance.us-only')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.atAGlance.returns.no')).toBeInTheDocument();
    await waitFor(() => expect(postJson).toHaveBeenCalled());
    // The AI sees only the facts: no title, no description, no price
    const [path, body] = postJson.mock.calls[0];
    expect(path).toBe('/api/ai/at-a-glance');
    expect(body).toEqual({
      facts: {
        days: 2,
        price: 'paid',
        pickup: false,
        signature: true,
        international: false,
        returns: false,
      },
    });
  });

  it('uses the AI wording, with the real shipping price put in, and keeps the guarantee line', async () => {
    useAiFeatures.mockReturnValue({ atAGlance: true });
    postJson.mockResolvedValue({
      ok: true,
      lines: {
        ship: 'Ships within 2 business days for {price}.',
        returns: "This seller doesn't take change-of-mind returns.",
      },
    });
    render(<AtAGlance listing={listing} />);
    await waitFor(() =>
      expect(screen.getByText('Ships within 2 business days for $12.')).toBeInTheDocument()
    );
    expect(
      screen.getByText("This seller doesn't take change-of-mind returns.")
    ).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.atAGlance.signature')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.atAGlance.ship.paid')).toBe(null);
  });

  it('says where the listing ships, in words the AI never changes (22 features, 12)', async () => {
    useAiFeatures.mockReturnValue({ atAGlance: true });
    postJson.mockResolvedValue({
      ok: true,
      lines: { international: 'Ships outside the United States too, with a smile.' },
    });
    const shipsToCanada = {
      ...listing,
      attributes: {
        ...listing.attributes,
        publicData: { ...listing.attributes.publicData, shipsTo: 'us-canada' },
      },
    };
    render(<AtAGlance listing={shipsToCanada} />);
    await waitFor(() => expect(postJson).toHaveBeenCalled());
    // US-only launch rule: a listing that picked Canada earlier ships within the US only
    expect(screen.getByText('HeroDrop.shipsTo.glance.us-only')).toBeInTheDocument();
    expect(screen.queryByText(/with a smile/)).toBe(null);
  });

  it('keeps the older yes or no line while "Ships to" is switched off', () => {
    useAiFeatures.mockReturnValue({ atAGlance: false });
    render(<AtAGlance listing={listing} />, {
      initialState: { capeswapFeatures22: { switches: { shipsTo: false } } },
    });
    expect(screen.getByText('HeroDrop.atAGlance.international.no')).toBeInTheDocument();
  });

  it('never says it ships outside the US, even when the older answer says yes (US-only launch rule)', () => {
    useAiFeatures.mockReturnValue({ atAGlance: false });
    const older = {
      ...listing,
      attributes: {
        ...listing.attributes,
        publicData: { ...listing.attributes.publicData, shipsInternationally: 'yes' },
      },
    };
    render(<AtAGlance listing={older} />, {
      initialState: { capeswapFeatures22: { switches: { shipsTo: false } } },
    });
    expect(screen.getByText('HeroDrop.atAGlance.international.no')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.atAGlance.international.yes')).toBe(null);
  });

  it('still shows the box with its plain lines while the switch is off (fix #15)', () => {
    useAiFeatures.mockReturnValue({ atAGlance: false });
    render(<AtAGlance listing={listing} />);
    expect(screen.getByText('HeroDrop.atAGlance.title')).toBeInTheDocument();
    expect(document.querySelector('[data-line="guarantee"]')).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();
  });
});

describe('CapeSwap new 12 (4): Ships from in "Good to know"', () => {
  const withPlace = {
    ...listing,
    attributes: {
      ...listing.attributes,
      publicData: {
        ...listing.attributes.publicData,
        shipsFrom: { country: 'US', region: 'TX' },
      },
    },
  };

  it('says where it ships from, right after the shipping line', () => {
    useAiFeatures.mockReturnValue({});
    const { container } = render(<AtAGlance listing={withPlace} />, {
      initialState: { capeswapNew12: { switches: { shipsFrom: true } } },
      messages: { 'HeroDrop.new12.shipsFrom.glance': 'Ships from {place}.' },
    });
    expect(lineIds(container).slice(0, 2)).toEqual(['ship', 'shipsFrom']);
    expect(screen.getByText('Ships from Texas, United States.')).toBeInTheDocument();
  });

  it('says nothing while the switch is off', () => {
    useAiFeatures.mockReturnValue({});
    const { container } = render(<AtAGlance listing={withPlace} />, {
      initialState: { capeswapNew12: { switches: { shipsFrom: false } } },
    });
    expect(lineIds(container)).not.toContain('shipsFrom');
  });
});
