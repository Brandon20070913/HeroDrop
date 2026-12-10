import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import SafetyQueues from './SafetyQueues';

const { screen, userEvent, waitFor, within } = testingLibrary;

const ME = '00000000-0000-4000-8000-0000000000a1';
const SAM = '00000000-0000-4000-8000-0000000000b2';
const ORDER = '00000000-0000-4000-8000-0000000000c3';

const page = (extra = {}) => ({
  ok: true,
  switches: {
    dealBlocker: true,
    verifiedLinks: true,
    sellerLimits: true,
    priceCheck: true,
    blockReport: true,
    reviewGate: false,
  },
  adminUserId: ME,
  adminRule: 'ids',
  limits: { sales: 3, listings: 10, priceCents: 50000, lowPricePercent: 40 },
  salesCounted: true,
  reports: [],
  messages: [],
  links: [],
  founders: [],
  dropped: 0,
  ...extra,
});

// A pretend server: "routes" answers each path with a body, or { status, body }
const serve = routes => {
  const calls = [];
  window.fetch = jest.fn((url, options) => {
    const path = `${url}`.replace(/^https?:\/\/[^/]+/, '');
    const body = options?.body ? JSON.parse(options.body) : null;
    calls.push({ path, body });
    const answer = routes(path, body) || { ok: true };
    const status = answer.status || 200;
    return Promise.resolve({
      ok: status < 400,
      status,
      json: () => Promise.resolve(answer.body || answer),
    });
  });
  return calls;
};

const section = name => screen.getByRole('heading', { name }).closest('section');

afterEach(() => {
  delete window.fetch;
});

describe('The admin page: safety lists (22 features, batch 1)', () => {
  it('shows the four lists, empty', async () => {
    serve(() => page());
    render(<SafetyQueues />, { messages });
    expect(await screen.findByRole('heading', { name: 'Flagged messages' })).toBeInTheDocument();
    expect(screen.getByText('No flagged messages.')).toBeInTheDocument();
    expect(screen.getByText('No reports.')).toBeInTheDocument();
    expect(screen.getByText('No requests.')).toBeInTheDocument();
    expect(screen.getByText('No founding sellers yet.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'New sellers can have 10 open listings, each up to $500, until they have 3 completed sales. A founding seller skips these limits.'
      )
    ).toBeInTheDocument();
  });

  it('lists a flagged message with what was found, and clears it with "Looked at it"', async () => {
    const user = userEvent.setup();
    let cleared = false;
    const calls = serve(path => {
      if (path.endsWith('/decide')) {
        cleared = true;
        return { ok: true };
      }
      return page({
        messages: cleared
          ? []
          : [
              {
                id: 'aaaa1111bbbb2222',
                k: 'message',
                tx: ORDER,
                sender: SAM,
                name: 'Sam',
                kinds: ['phone', 'payment'],
                toBlocker: true,
                text: 'zelle me at 555-123-4567',
                at: '2026-12-09T10:00:00.000Z',
              },
            ],
      });
    });
    render(<SafetyQueues />, { messages });
    const list = within(await waitFor(() => section('Flagged messages')));
    expect(await list.findByText('zelle me at 555-123-4567')).toBeInTheDocument();
    expect(list.getByText('Phone number')).toBeInTheDocument();
    expect(list.getByText('Payment app')).toBeInTheDocument();
    expect(list.getByText('Sent to someone who blocked them')).toBeInTheDocument();
    expect(list.getByRole('link', { name: 'Sam' })).toHaveAttribute('href', `/u/${SAM}`);
    expect(list.getByText(`Order ${ORDER}`)).toBeInTheDocument();
    await user.click(list.getByRole('button', { name: 'Looked at it' }));
    await waitFor(() => expect(screen.getByText('No flagged messages.')).toBeInTheDocument());
    expect(calls.find(c => c.path.endsWith('/decide')).body).toEqual({
      id: 'aaaa1111bbbb2222',
      action: 'done',
    });
  });

  it('lists a report with its reason and never who sent it', async () => {
    serve(() =>
      page({
        reports: [
          {
            id: 'cccc3333dddd4444',
            k: 'report',
            type: 'thread',
            target: ORDER,
            about: SAM,
            name: 'Sam',
            reason: 'rude-or-abusive',
            by: 'f00dfeed',
            at: '2026-12-09T10:00:00.000Z',
          },
        ],
      })
    );
    render(<SafetyQueues />, { messages });
    const list = within(await waitFor(() => section('Reports about people and chats')));
    expect(await list.findByText('Rude or abusive')).toBeInTheDocument();
    expect(list.getByText(/About a chat with/)).toHaveTextContent('About a chat with Sam');
    expect(list.getByText(`Order ${ORDER}`)).toBeInTheDocument();
    expect(screen.queryByText(/f00dfeed/)).not.toBeInTheDocument();
  });

  it('shows a link request with its code, and approves or rejects it', async () => {
    const user = userEvent.setup();
    const calls = serve(path =>
      path.endsWith('/decide')
        ? { ok: true }
        : page({
            links: [
              {
                id: 'eeee5555ffff6666',
                k: 'link',
                user: SAM,
                name: 'Sam',
                platform: 'instagram',
                handle: 'samcollects',
                code: 'CAPE-ABC234',
                at: '2026-12-09T10:00:00.000Z',
              },
              {
                id: 'eeee5555ffff7777',
                k: 'link',
                user: SAM,
                name: 'Sam',
                platform: 'discord',
                handle: 'sam.c',
                code: 'CAPE-XYZ789',
                at: '2026-12-09T10:00:00.000Z',
              },
            ],
          })
    );
    render(<SafetyQueues />, { messages });
    const list = within(await waitFor(() => section('Verified link requests')));
    const link = await list.findByRole('link', { name: '@samcollects' });
    expect(link).toHaveAttribute('href', 'https://www.instagram.com/samcollects/');
    expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    expect(list.getByText(/in this Instagram bio/)).toHaveTextContent(
      'Look for CAPE-ABC234 in this Instagram bio.'
    );
    // A Discord name has no page to open
    expect(list.queryByRole('link', { name: '@sam.c' })).not.toBeInTheDocument();
    expect(list.getByText(/names have no page/)).toHaveTextContent('CAPE-XYZ789');
    await user.click(list.getAllByRole('button', { name: 'Approve' })[0]);
    await waitFor(() => expect(calls.some(c => c.path.endsWith('/decide'))).toBe(true));
    expect(calls.find(c => c.path.endsWith('/decide')).body).toEqual({
      id: 'eeee5555ffff6666',
      action: 'approve',
    });
    await user.click(list.getAllByRole('button', { name: 'Reject' })[1]);
    await waitFor(() => expect(calls.filter(c => c.path.endsWith('/decide'))).toHaveLength(2));
    expect(calls.filter(c => c.path.endsWith('/decide'))[1].body).toEqual({
      id: 'eeee5555ffff7777',
      action: 'reject',
    });
  });

  it('makes and removes a founding seller', async () => {
    const user = userEvent.setup();
    const calls = serve((path, body) => {
      if (path.endsWith('/founding-seller')) {
        return body.on
          ? { ok: true, name: 'Sam', founders: [{ id: SAM, name: 'Sam' }] }
          : { ok: true, founders: [] };
      }
      return page();
    });
    render(<SafetyQueues />, { messages });
    const field = await screen.findByLabelText("Seller's profile link or user ID");
    const add = screen.getByRole('button', { name: 'Make founding seller' });
    expect(add).toBeDisabled();
    await user.type(field, `https://capeswap.com/u/${SAM}`);
    await user.click(add);
    expect(await screen.findByText('Sam is now a founding seller.')).toBeInTheDocument();
    expect(calls.find(c => c.path.endsWith('/founding-seller')).body).toEqual({
      user: `https://capeswap.com/u/${SAM}`,
      on: true,
    });
    expect(field).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Remove Sam from founding sellers' }));
    await waitFor(() => expect(screen.getByText('No founding sellers yet.')).toBeInTheDocument());
    expect(calls.filter(c => c.path.endsWith('/founding-seller'))[1].body).toEqual({
      user: SAM,
      on: false,
    });
  });

  it('says so when nobody is found, and when sales are not counted', async () => {
    const user = userEvent.setup();
    serve(path =>
      path.endsWith('/founding-seller')
        ? { status: 404, body: { ok: false } }
        : page({ salesCounted: false })
    );
    render(<SafetyQueues />, { messages });
    expect(
      await screen.findByText(/Completed sales aren't being counted on this server/)
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Seller's profile link or user ID"), SAM);
    await user.click(screen.getByRole('button', { name: 'Make founding seller' }));
    expect(await screen.findByText('No member found with that link or ID.')).toBeInTheDocument();
  });

  it('explains the missing set-up once, and hides a list whose feature is off and empty', async () => {
    serve(() =>
      page({
        setupNeeded: 'keeper',
        adminRule: 'emails',
        switches: { dealBlocker: false, blockReport: false, verifiedLinks: true },
      })
    );
    render(<SafetyQueues />, { messages });
    expect(await screen.findByText(/ADMIN_USER_IDS isn't set on this server/)).toHaveTextContent(
      `ADMIN_USER_IDS=${ME}`
    );
    expect(screen.queryByText(/opened for you through ADMIN_EMAILS/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Flagged messages' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Reports about people and chats' })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Verified link requests' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Founding sellers' })).not.toBeInTheDocument();
  });

  // CapeSwap Shelf shot reviews (22 features, 22)
  it('shows review photos waiting, and approves or turns them down', async () => {
    const user = userEvent.setup();
    const shot = {
      id: 'c'.repeat(16),
      k: 'shot',
      at: '2027-01-05T12:00:00.000Z',
      tx: ORDER,
      buyer: ME,
      buyerName: 'Bea',
      seller: SAM,
      sellerName: 'Sam',
      title: 'Iron Man statue',
      photos: [
        {
          url: 'https://sharetribe.imgix.net/m/p1?w=480',
          full: 'https://sharetribe.imgix.net/m/p1?w=750',
        },
      ],
    };
    const calls = serve(path =>
      path === '/api/capeswap/admin/safety'
        ? page({ switches: { ...page().switches, shelfShots: true }, shots: [shot] })
        : { ok: true }
    );
    render(<SafetyQueues />, { messages });
    const waiting = await screen.findByRole('heading', {
      name: 'Review photos waiting for approval',
    });
    const box = waiting.closest('section');
    expect(within(box).getByText(/bought Iron Man statue from/)).toBeInTheDocument();
    const photo = within(box).getByRole('img', { name: 'Photo 1 from Bea of Iron Man statue' });
    expect(photo).toHaveAttribute('src', 'https://sharetribe.imgix.net/m/p1?w=750');
    await user.click(within(box).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        path: '/api/capeswap/admin/safety/decide',
        body: { id: shot.id, action: 'approve' },
      })
    );
    await user.click(within(box).getByRole('button', { name: 'Turn down' }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        path: '/api/capeswap/admin/safety/decide',
        body: { id: shot.id, action: 'reject' },
      })
    );
  });

  it('lists the photos showing now, with Take down', async () => {
    const user = userEvent.setup();
    const approved = n => ({
      url: `https://sharetribe.imgix.net/m/a${n}`,
      tx: ORDER,
      by: 'Bea',
      title: 'Iron Man statue',
      seller: SAM,
      shop: 'Sam',
    });
    const calls = serve(path =>
      path === '/api/capeswap/admin/safety'
        ? page({
            switches: { ...page().switches, shelfShots: true },
            shots: [],
            approvedShots: [approved(1), approved(2)],
          })
        : { ok: true }
    );
    render(<SafetyQueues />, { messages });
    expect(await screen.findByText('No review photos are waiting.')).toBeInTheDocument();
    const box = section('Review photos showing now');
    // Two photos of one order are one line
    expect(within(box).getAllByRole('img')).toHaveLength(2);
    expect(within(box).getAllByRole('button', { name: 'Take down' })).toHaveLength(1);
    await user.click(within(box).getByRole('button', { name: 'Take down' }));
    await waitFor(() =>
      expect(calls).toContainEqual({
        path: '/api/capeswap/admin/shelf-shots/take-down',
        body: { transactionId: ORDER },
      })
    );
  });

  it('shows nothing to someone the server turns away', async () => {
    serve(() => ({ status: 404, body: { ok: false } }));
    const { container } = render(<SafetyQueues />, { messages });
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
