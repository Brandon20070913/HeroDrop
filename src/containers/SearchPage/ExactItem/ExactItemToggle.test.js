import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  getDefaultConfiguration,
  getRouteConfiguration,
} from '../../../util/testHelpers';
import { useAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';

import ExactItemToggle, { exactNumberOf } from './ExactItemToggle';

jest.mock('../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor, userEvent } = testingLibrary;

const baseConfig = getDefaultConfiguration();
const withField = {
  ...baseConfig,
  listing: {
    ...baseConfig.listing,
    listingFields: [...(baseConfig.listing?.listingFields || []), { key: 'itemNumber' }],
  },
};
const routeConfiguration = getRouteConfiguration(baseConfig.layout);

const renderToggle = (search, config = withField) => {
  const history = { push: jest.fn(), replace: jest.fn() };
  render(
    <ExactItemToggle
      location={{ pathname: '/s', search }}
      history={history}
      config={config}
      routeConfiguration={routeConfiguration}
    />,
    { config, routeConfiguration }
  );
  return history;
};

describe('Exactly this item', () => {
  it('offers "Only this exact item" for a clear number, with no AI, and turns it on', async () => {
    useAiFeatures.mockReturnValue({ exactItem: true });
    const history = renderToggle('?keywords=lego%2075192');
    const toggle = screen.getByRole('button', { name: /HeroDrop.exactItem.toggle/ });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(postJson).not.toHaveBeenCalled();
    await userEvent.click(toggle);
    expect(history.push).toHaveBeenCalledWith(expect.stringContaining('exact=75192'));
  });

  it('asks the AI about an unclear number, and shows nothing when it says no', async () => {
    useAiFeatures.mockReturnValue({ exactItem: true });
    postJson.mockResolvedValue({ ok: true, itemNumber: null });
    renderToggle('?keywords=batman%201989');
    await waitFor(() =>
      expect(postJson).toHaveBeenCalledWith('/api/ai/exact-item', { query: 'batman 1989' })
    );
    expect(screen.queryByRole('button')).toBe(null);
  });

  it('shows nothing without the item number field or with the switch off', () => {
    useAiFeatures.mockReturnValue({ exactItem: true });
    renderToggle('?keywords=lego%2075192', baseConfig);
    expect(screen.queryByRole('button')).toBe(null);
    useAiFeatures.mockReturnValue({ exactItem: false });
    renderToggle('?keywords=lego%2075192');
    expect(screen.queryByRole('button')).toBe(null);
  });

  // The address reader turns a search of only digits into a number
  it('works for a search of only the number', async () => {
    useAiFeatures.mockReturnValue({ exactItem: true });
    postJson.mockResolvedValue({ ok: true, itemNumber: '75192' });
    renderToggle('?keywords=75192');
    expect(
      await screen.findByRole('button', { name: /HeroDrop.exactItem.toggle/ })
    ).toBeInTheDocument();
    expect(exactNumberOf('?keywords=lego&exact=75192', withField)).toBe('75192');
  });

  it('finds the number for the "Exact match" labels', () => {
    expect(exactNumberOf('?keywords=lego%2075192', withField)).toBe('75192');
    expect(exactNumberOf('?keywords=lego&exact=%2310497', withField)).toBe('10497');
    expect(exactNumberOf('?keywords=lego%2075192', baseConfig)).toBe('');
  });
});
