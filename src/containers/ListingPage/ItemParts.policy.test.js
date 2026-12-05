import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configHeroDropPolicy from '../../config/configHeroDropPolicy';

import { ItemGuaranteeText, ItemInfoTile, TILE_GUARANTEE } from './ItemParts';

// The guarantee tile with the policy links switched on, whichever way the real switch stands.
jest.mock('../../config/configHeroDropPolicy', () => ({
  __esModule: true,
  default: {
    linksOn: true,
    pages: { fees: 'fees', shipping: 'shipping', returns: 'returns-and-refunds' },
  },
}));

const { screen } = testingLibrary;

const renderTile = () =>
  render(
    <ItemInfoTile icon={TILE_GUARANTEE}>
      <ItemGuaranteeText />
    </ItemInfoTile>
  );

// In tests every text is shown as its own key
describe('The item page guarantee tile and the Returns and refunds page', () => {
  afterEach(() => {
    configHeroDropPolicy.linksOn = true;
  });

  it('uses the sentence with the link while the links are on', () => {
    renderTile();
    expect(screen.getByText('HeroDrop.item.guaranteeLinked')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.item.guarantee')).toBeNull();
  });

  it('keeps the plain sentence while the links are off', () => {
    configHeroDropPolicy.linksOn = false;
    renderTile();
    expect(screen.getByText('HeroDrop.item.guarantee')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.item.guaranteeLinked')).toBeNull();
  });
});
