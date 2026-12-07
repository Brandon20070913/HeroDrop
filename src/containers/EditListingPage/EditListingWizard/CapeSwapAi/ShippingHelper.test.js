import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { postJson } from '../../../../util/capeswapOneTap';

import ShippingHelper from './ShippingHelper';

jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));
jest.mock('../../../../util/capeswapShipping', () => ({
  ...jest.requireActual('../../../../util/capeswapShipping'),
  rememberShipping: () => () => Promise.resolve(),
}));

const { screen, waitFor, userEvent } = testingLibrary;
const { Money, UUID } = sdkTypes;

const listing = cents => ({
  id: new UUID('listing-1'),
  attributes: { price: new Money(cents, 'USD') },
});

describe('ShippingHelper', () => {
  it('fills in the AI box and weight, shows the estimate, and uses it only on tap', async () => {
    postJson.mockResolvedValue({ ok: true, box: 'medium', weightPounds: 2.4, why: 'Padded box.' });
    const applied = [];
    render(<ShippingHelper listing={listing(4000)} onApply={c => applied.push(c)} />);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.button' }));
    await waitFor(() => expect(screen.getByText('Padded box.')).toBeInTheDocument());
    expect(screen.getByLabelText('HeroDrop.shippingHelper.weightLabel')).toHaveValue(2.4);
    expect(applied).toEqual([]);
    expect(screen.queryByText('HeroDrop.shippingHelper.overLimit')).toBe(null);
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.use' }));
    expect(applied).toEqual([1800]);
  });

  it('reminds about signature and insurance over $500, and works without the AI', async () => {
    postJson.mockResolvedValue({ ok: false, error: 'busy' });
    const applied = [];
    render(<ShippingHelper listing={listing(65000)} onApply={c => applied.push(c)} />);
    expect(screen.getByText('HeroDrop.shippingHelper.overLimit')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.button' }));
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.shippingHelper.pickYourself')).toBeInTheDocument()
    );
    await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.shippingHelper.use' }));
    // Medium box, 1 lb: $14, plus $3.50 signature and $7 insurance, rounded up
    expect(applied).toEqual([2500]);
  });
});
