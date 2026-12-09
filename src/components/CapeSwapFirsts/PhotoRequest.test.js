import React from 'react';
import '@testing-library/jest-dom';

import { renderToString } from 'react-dom/server';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';

import messages from '../../translations/en.json';
import PhotoRequest from './PhotoRequest';
import PhotoRequestsBadge from './PhotoRequestsBadge';

const { screen, userEvent, waitFor } = testingLibrary;

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const hoursAgo = h => new Date(Date.now() - h * 3600 * 1000).toISOString();
const request = (id, angle, extra = {}) => ({
  id,
  angle,
  note: '',
  count: 1,
  createdAt: hoursAgo(2),
  status: 'open',
  ...extra,
});

const listingWith = (photoRequests = [], extra = {}) => ({
  id: { uuid: LISTING },
  attributes: {
    title: 'Batman statue',
    state: 'published',
    publicData: { imageLabels: { img2: 'request:back:aaaaaa222222' } },
    metadata: { photoRequests },
  },
  images: [
    { id: { uuid: 'img1' }, attributes: { variants: {} } },
    { id: { uuid: 'img2' }, attributes: { variants: {} } },
  ],
  ...extra,
});

const buyer = (myPhotoRequests = []) => ({
  id: { uuid: 'buyer-1' },
  attributes: { profile: { privateData: { myPhotoRequests } } },
});

const mine = (requestId, angle) => ({
  listingId: LISTING,
  requestId,
  angle,
  createdAt: hoursAgo(2),
});

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});

afterEach(() => {
  delete window.fetch;
});

const Part = props => (
  <PhotoRequest
    listing={listingWith()}
    currentUser={buyer()}
    onManageDisableScrolling={() => null}
    {...props}
  />
);

describe('PhotoRequest (2) on the listing page', () => {
  it('shows "Request a photo" to a signed-in buyer, and nothing to the seller', () => {
    const { rerender, container } = render(<Part />, { messages });
    expect(screen.getByRole('button', { name: 'Request a photo' })).toBeInTheDocument();
    rerender(<Part isOwnListing />);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks a visitor who is not signed in to log in first (fix #15)', () => {
    render(<Part currentUser={null} />, { messages });
    expect(screen.getByRole('link', { name: 'Request a photo' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('button', { name: 'Request a photo' })).not.toBeInTheDocument();
  });

  it('draws what the server draws until the page has loaded (fix #15)', () => {
    // The server draws every page as signed out. The browser already knows who is signed in on
    // its first draw, and that draw must match the server's, or React redraws the whole page.
    const drawn = (props, initialState) =>
      renderToString(
        <TestProvider initialState={initialState} messages={messages}>
          <Part {...props} />
        </TestProvider>
      );
    const signedIn = { auth: { isAuthenticated: true } };
    const onServer = drawn({ currentUser: null });
    expect(drawn({ isOwnListing: true }, signedIn)).toEqual(onServer);
    expect(drawn({}, signedIn)).toEqual(onServer);
    expect(drawn({ currentUser: null })).toEqual(onServer);
  });

  it('puts "Ask about this item" beside it, under "Questions before you buy" (fix #15)', () => {
    render(<Part askButton={<button type="button">Ask about this item</button>} />, { messages });
    expect(
      screen.getByRole('heading', { level: 2, name: 'Questions before you buy' })
    ).toBeInTheDocument();
    const ask = screen.getByRole('button', { name: 'Ask about this item' });
    const request = screen.getByRole('button', { name: 'Request a photo' });
    expect(ask.parentElement).toBe(request.parentElement);
  });

  it('sends the angle and the note, and shows the answer', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        joined: false,
        photoRequests: [request('aaaaaa111111', 'feet', { note: 'Left foot' })],
        myPhotoRequests: [mine('aaaaaa111111', 'feet')],
      }),
    }));
    render(<Part />, { messages });
    await user.click(screen.getByRole('button', { name: 'Request a photo' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(screen.getByRole('alert')).toHaveTextContent("Pick the photo you'd like.");
    await user.click(screen.getByRole('radio', { name: 'Feet or base' }));
    await user.type(screen.getByRole('textbox', { name: 'Note for the seller' }), 'Left foot');
    await user.click(screen.getByRole('button', { name: 'Send request' }));

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Request sent.'));
    const [url, options] = window.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/firsts\/photo-requests$/);
    expect(JSON.parse(options.body)).toEqual({
      listingId: LISTING,
      angle: 'feet',
      note: 'Left foot',
    });
    expect(
      screen.getByText('Asked for: Feet or base. Waiting for the seller.')
    ).toBeInTheDocument();
  });

  it('keeps contact details out of the note before anything is sent', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn();
    render(<Part />, { messages });
    await user.click(screen.getByRole('button', { name: 'Request a photo' }));
    await user.click(screen.getByRole('radio', { name: 'Back' }));
    await user.type(screen.getByRole('textbox', { name: 'Note for the seller' }), 'dm @toyking');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(screen.getByRole('alert')).toHaveTextContent("This isn't a chat.");
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('shows the daily limit the server answers', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ ok: false, error: 'limit-day', reason: 'daily-limit' }),
    }));
    render(<Part />, { messages });
    await user.click(screen.getByRole('button', { name: 'Request a photo' }));
    await user.click(screen.getByRole('radio', { name: 'Back' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('You can send 3 photo requests a day.')
    );
  });

  it('tells the buyer how their requests went, and opens the photo added for them', async () => {
    const user = userEvent.setup();
    const listing = listingWith([
      request('aaaaaa111111', 'feet', { createdAt: hoursAgo(24 * 8) }),
      request('aaaaaa222222', 'back', { status: 'answered' }),
      request('aaaaaa333333', 'flaw', { count: 2 }),
    ]);
    render(
      <Part
        listing={listing}
        currentUser={buyer([mine('aaaaaa111111', 'feet'), mine('aaaaaa222222', 'back')])}
      />,
      { messages }
    );
    expect(screen.getByText("Feet or base: the seller didn't add this photo.")).toBeInTheDocument();
    expect(screen.getByText(/Answered: Back\./)).toBeInTheDocument();
    // Not this buyer's request
    expect(screen.queryByText(/Close-up of a flaw/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'See the photo' }));
    expect(screen.getByRole('heading', { name: 'Added on request: Back' })).toBeInTheDocument();

    // The form shows which angles are already asked for
    await user.click(screen.getByTitle('Close modal'));
    await user.click(screen.getByRole('button', { name: 'Request a photo' }));
    expect(
      screen.getByRole('radio', { name: /Close-up of a flaw\s*Asked by 2 buyers/ })
    ).toBeInTheDocument();
  });

  it('is hidden while switched off', () => {
    const { container } = render(<Part />, {
      messages,
      initialState: { capeswapFirsts: { switches: { photoRequest: false }, familyMode: false } },
    });
    expect(container).toBeEmptyDOMElement();
  });
});

describe("PhotoRequestsBadge (2) on the seller's listings page", () => {
  it('counts the open requests and links to the photos step', () => {
    const listing = listingWith([
      request('aaaaaa111111', 'feet'),
      request('aaaaaa222222', 'back', { status: 'answered' }),
      request('aaaaaa333333', 'flaw', { createdAt: hoursAgo(24 * 8) }),
      request('aaaaaa444444', 'other'),
    ]);
    render(<PhotoRequestsBadge listing={listing} />, { messages });
    const link = screen.getByRole('link', { name: '2 photo requests' });
    expect(link.getAttribute('href')).toBe(`/l/batman-statue/${LISTING}/edit/photos`);
  });

  it('is hidden with nothing open', () => {
    const { container } = render(
      <PhotoRequestsBadge
        listing={listingWith([request('a1b2c3', 'feet', { status: 'closed' })])}
      />,
      { messages }
    );
    expect(container).toBeEmptyDOMElement();
  });
});
