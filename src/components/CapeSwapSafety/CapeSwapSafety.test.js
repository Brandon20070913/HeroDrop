import React from 'react';
import '@testing-library/jest-dom';

import { renderToString } from 'react-dom/server';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';

import messages from '../../translations/en.json';
import ReportBlock from './ReportBlock';
import VerifiedLinks from './VerifiedLinks';
import BlockedChatGate from './BlockedChatGate';
import { LowPriceNote, SellerLimitsNote } from './PriceNotes';
import { BlockedPeople, VerifiedLinksSettings } from './VerifiedLinksSettings';
import SendMessageForm from '../../containers/TransactionPage/SendMessageForm/SendMessageForm';

const { screen, userEvent, waitFor } = testingLibrary;
const { Money } = sdkTypes;

const ME = '00000000-0000-4000-8000-0000000000a1';
const SAM = '00000000-0000-4000-8000-0000000000b2';
const LISTING = '00000000-0000-4000-8000-0000000000c3';

const member = (privateData = {}) => ({
  id: { uuid: ME },
  type: 'currentUser',
  attributes: { profile: { displayName: 'Bea', privateData } },
});
const signedIn = privateData => ({ initialState: { user: { currentUser: member(privateData) } } });
const off = id => ({ capeswapFeatures22: { switches: { [id]: false } } });

const answers = body =>
  jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) }));
const sentBody = call => JSON.parse(call[1].body);

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});
afterEach(() => {
  delete window.fetch;
});

describe('Report and Block (22 features, 5)', () => {
  const links = (props, options) =>
    render(<ReportBlock type="user" targetId={SAM} userId={SAM} userName="Sam" {...props} />, {
      messages,
      ...signedIn(),
      ...options,
    });

  it('sends a report with one of the five reasons', async () => {
    const user = userEvent.setup();
    window.fetch = answers({ ok: true });
    links();
    await user.click(screen.getByRole('button', { name: 'Report this member' }));
    expect(screen.getByRole('heading', { name: 'Report this member' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map(r => r.value)).toEqual([
      'fake-or-bootleg',
      'scam',
      'rude-or-abusive',
      'offensive-photo',
      'other',
    ]);
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Scam' }));
    await user.click(send);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Thanks.'));
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/safety/report');
    expect(sentBody(window.fetch.mock.calls[0])).toEqual({ type: 'user', id: SAM, reason: 'scam' });
  });

  it('reports a listing and a chat by their own IDs', async () => {
    const user = userEvent.setup();
    window.fetch = answers({ ok: true });
    links({ type: 'listing', targetId: LISTING });
    await user.click(screen.getByRole('button', { name: 'Report this listing' }));
    await user.click(screen.getByRole('radio', { name: 'Fake or bootleg' }));
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(sentBody(window.fetch.mock.calls[0])).toEqual({
      type: 'listing',
      id: LISTING,
      reason: 'fake-or-bootleg',
    });
  });

  it('asks before blocking, then blocks', async () => {
    const user = userEvent.setup();
    window.fetch = answers({ ok: true, blocked: [SAM] });
    links();
    await user.click(screen.getByRole('button', { name: 'Block Sam' }));
    expect(screen.getByRole('heading', { name: 'Block Sam?' })).toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Block' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/safety/block');
    expect(sentBody(window.fetch.mock.calls[0])).toEqual({ userId: SAM });
  });

  it('offers Unblock for someone already blocked', async () => {
    const user = userEvent.setup();
    window.fetch = answers({ ok: true, blocked: [] });
    links({}, signedIn({ capeswapBlocked: [SAM] }));
    expect(screen.queryByRole('button', { name: 'Block Sam' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unblock Sam' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/safety/unblock');
  });

  it('asks a signed-out visitor to log in', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn();
    links({}, { initialState: {} });
    await user.click(screen.getByRole('button', { name: 'Report this member' }));
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('shows nothing on your own profile, with the switch off, or on the server', () => {
    const own = links({ targetId: ME, userId: ME });
    expect(own.container).toBeEmptyDOMElement();
    own.unmount();
    const offState = { initialState: { ...signedIn().initialState, ...off('blockReport') } };
    expect(links({}, offState).container).toBeEmptyDOMElement();
    const html = renderToString(
      <TestProvider messages={messages} initialState={signedIn().initialState}>
        <ReportBlock type="user" targetId={SAM} userId={SAM} userName="Sam" />
      </TestProvider>
    );
    expect(html).not.toContain('Report this member');
  });
});

describe('Block: what the pages hide', () => {
  it('replaces the message box when either person blocked the other', () => {
    const box = <p>the message box</p>;
    const none = render(<BlockedChatGate otherUserId={SAM}>{box}</BlockedChatGate>, {
      messages,
      ...signedIn(),
    });
    expect(screen.getByText('the message box')).toBeInTheDocument();
    none.unmount();

    const mine = render(<BlockedChatGate otherUserId={SAM}>{box}</BlockedChatGate>, {
      messages,
      ...signedIn({ capeswapBlocked: [SAM] }),
    });
    expect(screen.queryByText('the message box')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('You blocked this member');
    mine.unmount();

    render(<BlockedChatGate otherUserId={SAM}>{box}</BlockedChatGate>, {
      messages,
      ...signedIn({ capeswapBlockedBy: [SAM] }),
    });
    expect(screen.queryByText('the message box')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      "You and this member can't message each other."
    );
  });

  it('lists the people a member blocked, with Unblock', async () => {
    const user = userEvent.setup();
    window.fetch = answers({ ok: true, blocked: [] });
    render(<BlockedPeople />, {
      messages,
      ...signedIn({ capeswapBlocked: [SAM], capeswapBlockedNames: { [SAM]: 'Sam' } }),
    });
    expect(screen.getByRole('heading', { name: 'People you blocked' })).toBeInTheDocument();
    expect(screen.getByText('Sam')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unblock Sam' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(sentBody(window.fetch.mock.calls[0])).toEqual({ userId: SAM });
  });

  it('shows no list to a member who blocked nobody', () => {
    const { container } = render(<BlockedPeople />, { messages, ...signedIn() });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Verified collector links (22 features, 2) on a profile', () => {
  const seller = capeswapLinks => ({
    id: { uuid: SAM },
    attributes: { profile: { displayName: 'Sam', metadata: { capeswapLinks } } },
  });

  it('shows approved links only, as "Verified Instagram @handle"', () => {
    render(
      <VerifiedLinks
        user={seller({
          instagram: { handle: 'samcollects', status: 'approved' },
          reddit: { handle: 'Sam_Collects', status: 'pending' },
          discord: { handle: 'sam.c', status: 'approved' },
          whatnot: { handle: 'sam', status: 'rejected' },
        })}
      />,
      { messages }
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map(i => i.textContent)).toEqual([
      'Verified Instagram @samcollects',
      'Verified Discord @sam.c',
    ]);
    const link = screen.getByRole('link', { name: '@samcollects' });
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/samcollects/');
    expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    // A Discord name has no page of its own
    expect(screen.queryByRole('link', { name: '@sam.c' })).not.toBeInTheDocument();
  });

  it('shows nothing without an approved link, or with the switch off', () => {
    const none = render(
      <VerifiedLinks user={seller({ reddit: { handle: 'Sam', status: 'pending' } })} />,
      { messages }
    );
    expect(none.container).toBeEmptyDOMElement();
    none.unmount();
    const { container } = render(
      <VerifiedLinks user={seller({ instagram: { handle: 'sam', status: 'approved' } })} />,
      { messages, initialState: off('verifiedLinks') }
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Verified collector links (22 features, 2) in profile settings', () => {
  const PLATFORMS = ['instagram', 'reddit', 'discord', 'whatnot'];
  const serve = routes => {
    const calls = [];
    window.fetch = jest.fn((url, options) => {
      const path = `${url}`.replace(/^https?:\/\/[^/]+/, '');
      const body = options?.body ? JSON.parse(options.body) : null;
      calls.push({ path, body });
      const answer = routes(path, body);
      const status = answer.status || 200;
      return Promise.resolve({
        ok: status < 400,
        status,
        json: () => Promise.resolve(answer.body || answer),
      });
    });
    return calls;
  };

  it('gives a code for a link, then lets the seller remove it', async () => {
    const user = userEvent.setup();
    const pending = {
      handle: 'samcollects',
      url: 'https://www.instagram.com/samcollects/',
      code: 'CAPE-ABC234',
      status: 'pending',
    };
    const calls = serve(path => {
      if (path.endsWith('/links/request')) {
        return { ok: true, links: { instagram: pending } };
      }
      if (path.endsWith('/links/remove')) {
        return { ok: true, links: {} };
      }
      return { ok: true, ready: true, platforms: PLATFORMS, links: {} };
    });
    render(<VerifiedLinksSettings />, { messages });
    expect(
      await screen.findByRole('heading', { name: 'Verified collector links' })
    ).toBeInTheDocument();
    const field = screen.getByLabelText('Your Instagram link or name');
    const buttons = screen.getAllByRole('button', { name: 'Get my code' });
    expect(buttons).toHaveLength(4);
    expect(buttons[0]).toBeDisabled();
    await user.type(field, 'instagram.com/samcollects');
    await user.click(buttons[0]);
    expect(await screen.findByText('CAPE-ABC234')).toBeInTheDocument();
    expect(screen.getByText('Waiting for our check')).toBeInTheDocument();
    expect(screen.getByText('@samcollects')).toBeInTheDocument();
    expect(screen.getByText(/Put this code in your Instagram bio/)).toBeInTheDocument();
    expect(calls.find(c => c.path.endsWith('/links/request')).body).toEqual({
      platform: 'instagram',
      link: 'instagram.com/samcollects',
    });
    await user.click(screen.getByRole('button', { name: 'Remove your Instagram link' }));
    await waitFor(() => expect(screen.queryByText('CAPE-ABC234')).not.toBeInTheDocument());
    expect(calls.find(c => c.path.endsWith('/links/remove')).body).toEqual({
      platform: 'instagram',
    });
  });

  it('shows each state, and says so when a link is not one', async () => {
    const user = userEvent.setup();
    serve(path =>
      path.endsWith('/links/request')
        ? { status: 400, body: { ok: false, reason: 'bad-link' } }
        : {
            ok: true,
            ready: true,
            platforms: PLATFORMS,
            links: {
              instagram: { handle: 'sam', code: 'CAPE-AAA222', status: 'approved' },
              reddit: { handle: 'Sam_C', code: 'CAPE-BBB333', status: 'rejected' },
            },
          }
    );
    render(<VerifiedLinksSettings />, { messages });
    expect(await screen.findByText('Verified')).toBeInTheDocument();
    expect(screen.getByText(/This shows on your profile/)).toBeInTheDocument();
    expect(screen.getByText('Not verified')).toBeInTheDocument();
    expect(screen.getByText(/couldn't find the code CAPE-BBB333/)).toBeInTheDocument();
    // A verified link has no box; a rejected one can be tried again
    expect(screen.queryByLabelText('Your Instagram link or name')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Your Reddit link or name'), 'not a link!!');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "That doesn't look like a Reddit link or name."
    );
  });

  it('shows nothing with the switch off', () => {
    window.fetch = jest.fn();
    const { container } = render(<VerifiedLinksSettings />, {
      messages,
      initialState: off('verifiedLinks'),
    });
    expect(container).toBeEmptyDOMElement();
    expect(window.fetch).not.toHaveBeenCalled();
  });
});

describe('The price step notes (22 features, 3 and 4)', () => {
  const limits = (extra = {}) => ({
    limited: true,
    sales: 1,
    salesNeeded: 3,
    openListings: 4,
    maxListings: 10,
    maxPriceCents: 50000,
    warnWithin: 3,
    ...extra,
  });

  it('tells a new seller the limits before they hit them', () => {
    render(<SellerLimitsNote limits={limits()} price={new Money(4500, 'USD')} currency="USD" />, {
      messages,
    });
    const note = screen.getByRole('status');
    expect(note).toHaveTextContent('New seller limits');
    expect(note).toHaveTextContent(
      'Until you have 3 completed sales, you can have up to 10 open listings, each priced up to $500. You have 1 completed sale so far.'
    );
    expect(note).not.toHaveTextContent('open listings.');
  });

  it('mentions the count near the limit, and says so at the limit and over the price', () => {
    const near = render(
      <SellerLimitsNote limits={limits({ openListings: 8 })} price={null} currency="USD" />,
      { messages }
    );
    expect(screen.getByRole('status')).toHaveTextContent('You have 8 of 10 open listings.');
    near.unmount();

    const full = render(
      <SellerLimitsNote limits={limits({ openListings: 10 })} price={null} currency="USD" />,
      { messages }
    );
    expect(screen.getByRole('status')).toHaveTextContent("You've reached 10 open listings");
    full.unmount();

    // The same listing, already live, is one of the ten
    const live = render(
      <SellerLimitsNote limits={limits({ openListings: 10 })} price={null} currency="USD" isLive />,
      { messages }
    );
    expect(screen.getByRole('status')).not.toHaveTextContent("You've reached");
    live.unmount();

    render(<SellerLimitsNote limits={limits()} price={new Money(75000, 'USD')} currency="USD" />, {
      messages,
    });
    expect(screen.getByRole('status')).toHaveTextContent('This price is over the new seller limit');
  });

  it('shows nothing to a seller without limits', () => {
    const { container } = render(
      <SellerLimitsNote limits={null} price={new Money(75000, 'USD')} currency="USD" />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('asks "Typo?" under 40% of the retail price', () => {
    const low = render(
      <LowPriceNote price={new Money(4000, 'USD')} retailPrice={new Money(40000, 'USD')} />,
      { messages }
    );
    expect(screen.getByRole('status')).toHaveTextContent('Typo? Retail was $400.');
    low.unmount();

    const fair = render(
      <LowPriceNote price={new Money(16000, 'USD')} retailPrice={new Money(40000, 'USD')} />,
      { messages }
    );
    expect(fair.container).toBeEmptyDOMElement();
    fair.unmount();

    const noRetail = render(<LowPriceNote price={new Money(4000, 'USD')} retailPrice={null} />, {
      messages,
    });
    expect(noRetail.container).toBeEmptyDOMElement();
    noRetail.unmount();

    const { container } = render(
      <LowPriceNote price={new Money(4000, 'USD')} retailPrice={new Money(40000, 'USD')} />,
      { messages, initialState: off('priceCheck') }
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Off-site deal blocker (22 features, 1) in the chat', () => {
  const form = props =>
    render(<SendMessageForm formId="chat" onSubmit={jest.fn()} {...props} />, { messages });

  it('does not send a stopped message, and shows the notice with Edit', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    form({ onSubmit, offsiteCheck: text => /zelle/i.test(text) });
    const box = screen.getByRole('textbox');
    await user.type(box, 'Can you do Zelle?');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Paying outside CapeSwap means no Guarantee. Keep payments here.'
    );
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box).toHaveValue('Can you do Zelle?');
  });

  it('sends an ordinary message, and every message while the check is off', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn();
    const checked = form({ onSubmit, offsiteCheck: text => /zelle/i.test(text) });
    await user.type(screen.getByRole('textbox'), 'Thanks, shipping tomorrow');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toEqual({ message: 'Thanks, shipping tomorrow' });
    checked.unmount();

    const unchecked = jest.fn();
    form({ onSubmit: unchecked, offsiteCheck: null });
    await user.type(screen.getByRole('textbox'), 'zelle');
    await user.click(screen.getByRole('button', { name: 'Send message' }));
    expect(unchecked).toHaveBeenCalledTimes(1);
  });
});
