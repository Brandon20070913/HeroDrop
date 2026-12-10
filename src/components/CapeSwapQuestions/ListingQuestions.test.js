/**
 * Trust rebuild (1-6): public questions and answers on the listing page, and "2 questions to
 * answer" on the seller's listings page.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { renderToString } from 'react-dom/server';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
  withTrustSwitches,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import ListingQuestions from './ListingQuestions';
import QuestionsWaitingBadge from './QuestionsWaitingBadge';

const { screen, userEvent, waitFor, within } = testingLibrary;

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const Q1 = 'q000000000001';
const Q2 = 'q000000000002';
const hoursAgo = h => new Date(Date.now() - h * 3600 * 1000).toISOString();

const saved = [
  { id: Q2, q: 'Is the spine stress visible from the front?', at: hoursAgo(3) },
  {
    id: Q1,
    q: 'Was it stored bagged and boarded? [hidden]',
    at: hoursAgo(30),
    a: 'Yes, since 1998, in a short box.',
    aAt: hoursAgo(2),
  },
];

const listingWith = (capeswapQuestions = saved, extra = {}) => ({
  id: { uuid: LISTING },
  type: 'listing',
  attributes: {
    title: 'Amazing Fantasy 15',
    state: 'published',
    metadata: { capeswapQuestions },
    ...extra,
  },
});

const member = { id: { uuid: 'member-1' }, type: 'currentUser', attributes: { profile: {} } };
const signedIn = { auth: { isAuthenticated: true } };

const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });

describe('Public questions and answers', () => {
  withTrustSwitches({ publicQuestions: true, buyerBadges: true });
  afterEach(() => {
    delete window.fetch;
  });

  it('shows the saved questions and answers to everyone, with contact details as hidden', () => {
    render(<ListingQuestions listing={listingWith()} currentUser={null} />, { messages });
    const section = screen.getByRole('region', { name: 'Questions and answers' });
    expect(section).toHaveTextContent(
      'Public. Everyone can read them, and the seller answers here.'
    );
    const items = within(section).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Is the spine stress visible from the front?');
    expect(items[0]).toHaveTextContent("Waiting for the seller's answer");
    expect(items[1]).toHaveTextContent('Was it stored bagged and boarded?');
    expect(within(items[1]).getByText('contact details hidden')).toBeInTheDocument();
    expect(items[1]).toHaveTextContent('Yes, since 1998, in a short box.');
    expect(items[1]).toHaveTextContent('— seller, 2h ago');
    expect(section).toHaveTextContent(
      'Phone numbers, emails and links are hidden automatically. Deals made outside CapeSwap are not covered by the Guarantee.'
    );
  });

  it('asks a visitor who is not signed in to sign in', () => {
    render(<ListingQuestions listing={listingWith()} currentUser={null} />, { messages });
    expect(
      screen.getByRole('link', { name: 'Sign in to ask the seller a question' })
    ).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('a signed-in member asks, and the new question shows right away', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() =>
      answer({
        ok: true,
        hidden: true,
        questions: [
          {
            id: 'q000000000003',
            question: 'Any marks on the back? [hidden]',
            askedAt: new Date().toISOString(),
            answer: null,
            answeredAt: null,
          },
        ],
      })
    );
    render(<ListingQuestions listing={listingWith([])} currentUser={member} />, {
      messages,
      initialState: signedIn,
    });
    expect(screen.getByText('No questions yet.')).toBeInTheDocument();
    await user.type(
      screen.getByRole('textbox', { name: 'Ask the seller a question' }),
      'Any marks on the back? Text me 555 123 4567'
    );
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() =>
      expect(
        screen.getByText(
          'Your question is posted, with contact details hidden. The seller gets a notification.'
        )
      ).toBeInTheDocument()
    );
    const [url, options] = window.fetch.mock.calls[0];
    expect(url).toContain('/api/capeswap/questions');
    expect(JSON.parse(options.body)).toEqual({
      listingId: LISTING,
      question: 'Any marks on the back? Text me 555 123 4567',
    });
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Any marks on the back?');
    expect(within(item).getByText('contact details hidden')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Ask the seller a question' })).toHaveValue('');
  });

  it("shows the server's reason when a question is refused", async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() =>
      Promise.resolve({
        ok: false,
        status: 409,
        json: () => Promise.resolve({ ok: false, error: 'conflict', reason: 'open' }),
      })
    );
    render(<ListingQuestions listing={listingWith([])} currentUser={member} />, {
      messages,
      initialState: signedIn,
    });
    await user.type(screen.getByRole('textbox', { name: 'Ask the seller a question' }), 'Hm?');
    await user.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You already have 3 questions waiting for this seller's answer."
    );
  });

  it('the seller answers instead of asking, and sees who asked with their buyer badges', async () => {
    const user = userEvent.setup();
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() =>
        answer({
          ok: true,
          askers: {
            [Q2]: { id: 'buyer-1', name: 'panelpal', buyerBadges: { 'good-citizen': true } },
          },
        })
      )
      .mockImplementationOnce(() =>
        answer({
          ok: true,
          hidden: false,
          questions: [
            {
              id: Q2,
              question: 'Is the spine stress visible from the front?',
              askedAt: hoursAgo(3),
              answer: 'Only under direct light.',
              answeredAt: new Date().toISOString(),
            },
          ],
        })
      );
    render(<ListingQuestions listing={listingWith()} isOwnListing currentUser={member} />, {
      messages,
      initialState: signedIn,
    });
    expect(screen.queryByRole('textbox', { name: 'Ask the seller a question' })).toBeNull();
    expect(screen.getByText('1 question waiting for your answer')).toBeInTheDocument();
    expect(await screen.findByText('Asked by panelpal')).toBeInTheDocument();
    expect(screen.getByText('Good Citizen')).toBeInTheDocument();
    expect(window.fetch.mock.calls[0][0]).toContain(
      `/api/capeswap/questions/askers?listingId=${LISTING}`
    );

    await user.type(
      screen.getByRole('textbox', { name: 'Your answer' }),
      'Only under direct light.'
    );
    await user.click(screen.getByRole('button', { name: 'Post answer' }));
    expect(await screen.findByText('Your answer is posted.')).toBeInTheDocument();
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({
      listingId: LISTING,
      questionId: Q2,
      answer: 'Only under direct light.',
    });
    expect(screen.getByText('Only under direct light.')).toBeInTheDocument();
  });

  it('draws what the server draws until the page has loaded', () => {
    const drawn = (props, initialState) =>
      renderToString(
        <TestProvider initialState={initialState} messages={messages}>
          <ListingQuestions listing={listingWith()} {...props} />
        </TestProvider>
      );
    const onServer = drawn({ currentUser: null });
    expect(drawn({ isOwnListing: true, currentUser: member }, signedIn)).toEqual(onServer);
    expect(drawn({ currentUser: member }, signedIn)).toEqual(onServer);
  });

  it('a closed listing with no questions shows nothing', () => {
    const { container } = render(
      <ListingQuestions listing={listingWith([], { state: 'closed' })} currentUser={null} />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('the seller sees how many are waiting on their listings page', () => {
    render(<QuestionsWaitingBadge listing={listingWith()} />, { messages });
    expect(screen.getByRole('link', { name: '1 question to answer' })).toHaveAttribute(
      'href',
      `/l/amazing-fantasy-15/${LISTING}#questions`
    );
  });
});

describe('Public questions and answers switched off', () => {
  withTrustSwitches({ publicQuestions: false });

  it('shows nothing', () => {
    const { container } = render(
      <>
        <ListingQuestions listing={listingWith()} currentUser={member} />
        <QuestionsWaitingBadge listing={listingWith()} />
      </>,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });
});
