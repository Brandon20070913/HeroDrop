import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { resetAiFeaturesForTests } from '../../../util/capeswapAi';
import messages from '../../../translations/en.json';

import AskThisItem, { AskThisItemBox } from './AskThisItem';

const { screen, userEvent, waitFor } = testingLibrary;

const aiMessages = Object.fromEntries(
  Object.entries(messages).filter(([key]) => key.startsWith('HeroDrop.ai.'))
);

describe('Ask about this item', () => {
  it('asks the question and shows the answer with its label', async () => {
    const onAsk = jest.fn(() =>
      Promise.resolve({ ok: true, kind: 'ai', answer: 'Yes. The listing says it is sealed.' })
    );
    render(<AskThisItemBox onAsk={onAsk} />, { messages: aiMessages });
    const user = userEvent.setup();

    const ask = screen.getByRole('button', { name: 'Ask' });
    expect(ask).toBeDisabled();
    await user.type(screen.getByLabelText('Your question about this item'), 'Is it  sealed? ');
    await user.click(ask);

    expect(onAsk).toHaveBeenCalledWith('Is it sealed?');
    expect(await screen.findByText('Yes. The listing says it is sealed.')).toBeInTheDocument();
    expect(screen.getByText('AI answer based on this listing.')).toBeInTheDocument();
    expect(screen.getByLabelText('Your question about this item')).toHaveValue('');
  });

  it('asks a suggested question with one tap', async () => {
    const onAsk = jest.fn(() =>
      Promise.resolve({ ok: true, kind: 'ai', answer: 'It ships with tracking.' })
    );
    render(<AskThisItemBox onAsk={onAsk} />, { messages: aiMessages });
    await userEvent.setup().click(screen.getByRole('button', { name: 'How will it ship?' }));
    expect(onAsk).toHaveBeenCalledWith('How will it ship?');
    expect(await screen.findByText('It ships with tracking.')).toBeInTheDocument();
  });

  it('shows a friendly message when the day is used up', async () => {
    const onAsk = jest.fn(() => Promise.resolve({ ok: false, error: 'limit-day' }));
    render(<AskThisItemBox onAsk={onAsk} />, { messages: aiMessages });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your question about this item'), 'Any flaws?');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You've asked 10 questions today. You can ask more tomorrow."
    );
  });

  // User friction #23
  it('points to the public questions when the AI cannot answer', async () => {
    const questions = document.createElement('section');
    questions.id = 'questions';
    document.body.appendChild(questions);
    const onAsk = jest.fn(() => Promise.resolve({ ok: false, error: 'timeout' }));
    render(<AskThisItemBox onAsk={onAsk} />, { messages: aiMessages });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your question about this item'), 'Any flaws?');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You can also ask the seller in Questions and answers.');
    expect(screen.getByRole('link', { name: 'Questions and answers' })).toHaveAttribute(
      'href',
      '#questions'
    );
    questions.remove();
  });

  it('says nothing more when the page has no public questions', async () => {
    const onAsk = jest.fn(() => Promise.resolve({ ok: false, error: 'timeout' }));
    render(<AskThisItemBox onAsk={onAsk} />, { messages: aiMessages });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Your question about this item'), 'Any flaws?');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).not.toHaveTextContent('ask the seller');
  });

  describe('on the item page', () => {
    const realFetch = window.fetch;
    afterEach(() => {
      window.fetch = realFetch;
      resetAiFeaturesForTests();
    });

    it('shows nothing while Ask is off', async () => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ ask: false }) })
      );
      render(<AskThisItem listingId="abc" show />, { messages: aiMessages });
      await waitFor(() => expect(window.fetch).toHaveBeenCalled());
      expect(screen.queryByText('Ask about this item')).not.toBeInTheDocument();
    });

    it("shows nothing on the seller's own listing", async () => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ ask: true }) })
      );
      render(<AskThisItem listingId="abc" show={false} />, { messages: aiMessages });
      await waitFor(() => expect(window.fetch).toHaveBeenCalled());
      expect(screen.queryByText('Ask about this item')).not.toBeInTheDocument();
    });

    it('shows the box while Ask is on', async () => {
      window.fetch = jest.fn(() =>
        Promise.resolve({ ok: true, json: () => Promise.resolve({ ask: true }) })
      );
      render(<AskThisItem listingId="abc" show />, { messages: aiMessages });
      expect(await screen.findByText('Ask about this item')).toBeInTheDocument();
    });
  });
});
