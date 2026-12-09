import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fetchAiFeatures, postAi } from '../../util/capeswapAi';

import EbayImportView from './EbayImportView';
import { CapeSwapEbayImportPageComponent } from './CapeSwapEbayImportPage';

// The page's own parts only: the top bar and footer load things of their own
jest.mock('../TopbarContainer/TopbarContainer', () => () => null);
jest.mock('../FooterContainer/FooterContainer', () => () => null);
jest.mock('../../util/capeswapAi', () => ({
  ...jest.requireActual('../../util/capeswapAi'),
  fetchAiFeatures: jest.fn(),
  postAi: jest.fn(),
}));

const { screen, fireEvent, waitFor } = testingLibrary;
const noop = () => {};

const startButton = () => screen.getByRole('button', { name: 'HeroDrop.ai.import.start' });
const tickBox = () => screen.getByRole('checkbox', { name: 'HeroDrop.ai.import.confirm' });

describe('Import your listings', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('keeps "Make drafts" off until a file is chosen and the box is ticked', () => {
    const onStart = jest.fn();
    const onConfirm = jest.fn();
    const { rerender } = render(
      <EbayImportView
        phase="pick"
        file={{ name: 'active-listings.csv' }}
        confirmed={false}
        onPickFile={noop}
        onConfirm={onConfirm}
        onStart={onStart}
      />
    );
    expect(screen.getByText('HeroDrop.ai.import.noMention')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.ai.import.confirmHint')).toBeInTheDocument();
    expect(tickBox()).not.toBeChecked();
    expect(startButton()).toBeDisabled();
    fireEvent.click(startButton());
    expect(onStart).not.toHaveBeenCalled();

    fireEvent.click(tickBox());
    expect(onConfirm).toHaveBeenCalledWith(true);

    rerender(
      <EbayImportView
        phase="pick"
        file={{ name: 'active-listings.csv' }}
        confirmed
        onPickFile={noop}
        onConfirm={onConfirm}
        onStart={onStart}
      />
    );
    expect(screen.queryByText('HeroDrop.ai.import.confirmHint')).not.toBeInTheDocument();
    expect(startButton()).toBeEnabled();
    fireEvent.click(startButton());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('reminds the seller not to mention CapeSwap on eBay after an import', () => {
    render(
      <EbayImportView
        phase="done"
        result={{ created: 2, skipped: [] }}
        onPickFile={noop}
        onStart={noop}
        onRetry={noop}
        onReset={noop}
      />
    );
    expect(screen.getByText('HeroDrop.ai.import.noMention')).toBeInTheDocument();
  });

  it('sends the file only after the tick, and says so to the server', async () => {
    fetchAiFeatures.mockResolvedValue({ import: true, photoMatch: false });
    postAi.mockResolvedValue({ ok: false, error: 'bad-file' });
    render(<CapeSwapEbayImportPageComponent />);

    const input = await waitFor(() => {
      const found = document.getElementById('capeswap-ebay-file');
      expect(found).not.toBe(null);
      return found;
    });
    const file = new window.File(['Title,Price\nLEGO set 75192,10.00'], 'active-listings.csv', {
      type: 'text/csv',
    });
    fireEvent.change(input, { target: { files: [file] } });

    expect(startButton()).toBeDisabled();
    fireEvent.click(startButton());
    expect(postAi).not.toHaveBeenCalled();

    fireEvent.click(tickBox());
    expect(startButton()).toBeEnabled();
    fireEvent.click(startButton());

    await waitFor(() => expect(postAi).toHaveBeenCalledTimes(1));
    expect(postAi).toHaveBeenCalledWith('/api/ai/import/read', {
      csv: 'Title,Price\nLEGO set 75192,10.00',
      confirmed: true,
    });
    // Only CapeSwap's own server is asked: nothing goes anywhere else
    postAi.mock.calls.forEach(([path]) => expect(path).toMatch(/^\/api\/ai\//));
  });
});
