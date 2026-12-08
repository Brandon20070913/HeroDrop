import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { useAiFeatures } from '../../util/capeswapAi';
import { postJson } from '../../util/capeswapOneTap';

import AskCapeSwap, { supportMailto } from './AskCapeSwap';

jest.mock('../../util/capeswapAi', () => ({
  ...jest.requireActual('../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor, userEvent } = testingLibrary;
const EMAIL = 'support@capeswap.com';

const askQuestion = async text => {
  await userEvent.type(screen.getByLabelText('HeroDrop.askCapeSwap.label'), text);
  await userEvent.click(screen.getByRole('button', { name: 'HeroDrop.askCapeSwap.button' }));
};

describe('Ask CapeSwap', () => {
  it('shows the answer, labeled, with the pages it comes from', async () => {
    useAiFeatures.mockReturnValue({ helpAssistant: true });
    postJson.mockResolvedValue({
      ok: true,
      sure: true,
      answer: 'Buyers pay no fees. The price you see is the price you pay, plus shipping.',
      sources: [{ id: 'fees', page: 'Fees', title: 'Fees', path: '/p/fees' }],
    });
    render(<AskCapeSwap email={EMAIL} />);
    await askQuestion('How much is the buyer fee?');
    await waitFor(() =>
      expect(
        screen.getByText(
          'Buyers pay no fees. The price you see is the price you pay, plus shipping.'
        )
      ).toBeInTheDocument()
    );
    expect(screen.getByText('HeroDrop.askCapeSwap.aiLabel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fees' })).toHaveAttribute('href', '/p/fees');
    expect(postJson).toHaveBeenCalledWith('/api/ai/help', {
      question: 'How much is the buyer fee?',
    });
  });

  it('says it is not sure and offers an email with the question filled in', async () => {
    useAiFeatures.mockReturnValue({ helpAssistant: true });
    postJson.mockResolvedValue({ ok: true, sure: false, answer: null, sources: [] });
    render(<AskCapeSwap email={EMAIL} />);
    await askQuestion('Where is my order 123?');
    const button = await screen.findByRole('link', { name: 'HeroDrop.askCapeSwap.emailButton' });
    expect(button.getAttribute('href')).toBe(
      supportMailto(EMAIL, 'Where is my order 123?', 'HeroDrop.askCapeSwap.emailSubject')
    );
    expect(button.getAttribute('href')).toContain('body=Where%20is%20my%20order%20123%3F');
  });

  it('offers the email when the assistant is resting, and shows no card while it is off', async () => {
    useAiFeatures.mockReturnValue({ helpAssistant: true });
    postJson.mockResolvedValue({ ok: false, error: 'off' });
    const { unmount } = render(<AskCapeSwap email={EMAIL} />);
    await askQuestion('Who pays for shipping?');
    expect(
      await screen.findByRole('link', { name: 'HeroDrop.askCapeSwap.emailButton' })
    ).toBeInTheDocument();
    unmount();
    useAiFeatures.mockReturnValue({ helpAssistant: false });
    const { container } = render(<AskCapeSwap email={EMAIL} />);
    expect(screen.queryByText('HeroDrop.askCapeSwap.title')).toBe(null);
    // The place stays, so the footer's Help link always lands somewhere
    expect(container.querySelector('#ask')).not.toBe(null);
  });
});
