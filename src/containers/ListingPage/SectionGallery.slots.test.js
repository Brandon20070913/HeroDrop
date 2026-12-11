import React from 'react';
import '@testing-library/jest-dom';

import { createImage, createListing } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import trust from '../../config/configCapeSwapTrust';

import SectionGallery from './SectionGallery';

const { screen } = testingLibrary;

const imageOf = uuid => {
  const image = createImage(uuid);
  const variant = { width: 400, height: 400, url: `https://x/${uuid}.jpg` };
  return {
    ...image,
    attributes: {
      ...image.attributes,
      variants: {
        'listing-card': { name: 'listing-card', ...variant },
        'scaled-small': { name: 'scaled-small', ...variant },
      },
    },
  };
};

// The category names Console gives
jest.mock('../../context/configurationContext', () => ({
  ...jest.requireActual('../../context/configurationContext'),
  useConfiguration: () => ({
    categoryConfiguration: {
      key: 'categoryLevel',
      categories: [{ id: 'trading-cards', name: 'Trading cards', subcategories: [] }],
    },
  }),
}));

const renderGallery = publicData => {
  const listing = {
    ...createListing('l1', { publicData: { categoryLevel1: 'trading-cards', ...publicData } }),
    images: ['a', 'b', 'c', 'd', 'e'].map(imageOf),
  };
  return render(
    <SectionGallery
      listing={listing}
      variantPrefix="listing-card"
      aspectWidth={1}
      aspectHeight={1}
    />
  );
};

// The photo gallery watches its own size, which the test page can't do
beforeAll(() => {
  window.ResizeObserver =
    window.ResizeObserver ||
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
});

const allSlots = { a: 'front', b: 'back', c: 'four-corners', d: 'surface' };

describe('photo labels on the listing page (trust rebuild 1-4)', () => {
  it('names each thumbnail by its slot and says every required photo is there', () => {
    renderGallery({ photoSlots: allSlots });
    ['front', 'back', 'four-corners', 'surface'].forEach(slot => {
      expect(screen.getByText(`HeroDrop.photoSlots.${slot}.name`)).toBeInTheDocument();
    });
    expect(screen.getByText('HeroDrop.photoSlots.allThere')).toBeInTheDocument();
  });

  it('labels the photos it has, but says nothing while a slot is missing', () => {
    renderGallery({ photoSlots: { a: 'front', b: 'back' } });
    expect(screen.getByText('HeroDrop.photoSlots.front.name')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.photoSlots.allThere')).toBeNull();
  });

  it('shows no labels on an older listing without slots', () => {
    renderGallery({});
    expect(screen.queryByText('HeroDrop.photoSlots.front.name')).toBeNull();
    expect(screen.queryByText('HeroDrop.photoSlots.allThere')).toBeNull();
  });

  it('shows no labels while the switch is off', () => {
    const before = trust.switches.photoLabels;
    trust.switches.photoLabels = false;
    try {
      renderGallery({ photoSlots: allSlots });
      expect(screen.queryByText('HeroDrop.photoSlots.front.name')).toBeNull();
      expect(screen.queryByText('HeroDrop.photoSlots.allThere')).toBeNull();
    } finally {
      trust.switches.photoLabels = before;
    }
  });
});
