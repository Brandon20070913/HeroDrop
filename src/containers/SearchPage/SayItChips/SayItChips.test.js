import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  getDefaultConfiguration,
  getRouteConfiguration,
} from '../../../util/testHelpers';
import { fakeIntl } from '../../../util/testData';
import { postJson } from '../../../util/capeswapOneTap';

import SayItChips from './SayItChips';

jest.mock('../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { waitFor } = testingLibrary;

const config = getDefaultConfiguration();
const routeConfiguration = getRouteConfiguration(config.layout);

const renderChips = search => {
  const history = { push: jest.fn(), replace: jest.fn() };
  render(
    <SayItChips
      location={{ pathname: '/s', search }}
      history={history}
      config={config}
      routeConfiguration={routeConfiguration}
      intl={fakeIntl}
    />,
    { config, routeConfiguration }
  );
  return history;
};

describe('Say-it search: the sentence in the address', () => {
  beforeEach(() => {
    postJson.mockReset();
  });

  // The address reader turns "sayit=1" into the number 1: this is what the Topbar sends
  it('reads the sentence the search box sent, and swaps it for the filters', async () => {
    postJson.mockResolvedValue({
      ok: true,
      usedAi: true,
      params: { keywords: 'Spider-Man', pub_universe: 'marvel' },
    });
    const history = renderChips('?keywords=sealed%20marvel%20spider-man%20figure&sayit=1');
    await waitFor(() =>
      expect(postJson).toHaveBeenCalledWith('/api/ai/search', {
        sentence: 'sealed marvel spider-man figure',
      })
    );
    await waitFor(() => expect(history.replace).toHaveBeenCalled());
    const to = history.replace.mock.calls[0][0];
    expect(to).toContain('pub_universe=marvel');
    expect(to).toContain('said=');
    expect(to).not.toContain('sayit=');
  });

  it('does nothing for a plain search', () => {
    renderChips('?keywords=spider-man');
    expect(postJson).not.toHaveBeenCalled();
  });
});
