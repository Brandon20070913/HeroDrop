import React from 'react';
import '@testing-library/jest-dom';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import SellPage from './SellPage';

const { screen, act, within } = testingLibrary;

const CLOSED = {
  capeswapLaunchMode: { launch: { mode: 'sellers_only', buyingOpens: '2027-01-20' } },
};
const OPEN = { capeswapLaunchMode: { launch: { mode: 'open', buyingOpens: '2027-01-20' } } };
const SIGNED_IN = { auth: { isAuthenticated: true } };
const SEALED = { capeswapSealed: { sealed: { on: true, fromVersion: 5, alias: 'claims-1' } } };

// The tools the server says are on (server/dataLoader.js, ducks/capeswapSellTools.duck.js)
const TOOLS = { capeswapSellTools: { tools: { snap: true, import: true } } };

// The tests start at "/"; the page's own buttons depend on being on /sell
const AtSellPage = ({ children }) => <StaticRouter location="/sell">{children}</StaticRouter>;

// The header loads parts of itself a moment later, so the render waits for that
const renderPage = async (initialState = {}) => {
  await act(async () => {
    render(
      <AtSellPage>
        <SellPage />
      </AtSellPage>,
      { messages, initialState }
    );
  });
};

describe('SellPage (/sell)', () => {
  it('says who it is for, how it works in 3 steps, the fee and Seller Protection', async () => {
    await renderPage(CLOSED);
    // The test marketplace is called MarketplaceX
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sell on MarketplaceX');
    expect(
      screen.getByText(/For collectors and shops selling superhero collectibles/)
    ).toBeInTheDocument();
    const steps = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(steps).toEqual(['List it', 'It sells', 'You get paid']);
    expect(screen.getByText('Listing is free.')).toBeInTheDocument();
    expect(
      screen.getByText('When it sells, MarketplaceX keeps 10% of the item price.')
    ).toBeInTheDocument();
    expect(screen.getByText(/Stripe sends your money to your bank account/)).toBeInTheDocument();
    expect(screen.getByText('Buyers pay before you ship.')).toBeInTheDocument();
    expect(screen.getByText(/You ship within 3 business days/)).toBeInTheDocument();
  });

  it('says when buyers arrive only while buying is closed', async () => {
    await renderPage(CLOSED);
    expect(screen.getByTestId('sell-page-buyers-arrive')).toHaveTextContent(
      'Buyers arrive January 20.'
    );
  });

  it('leaves out the buyers line once buying is open', async () => {
    await renderPage(OPEN);
    expect(screen.queryByTestId('sell-page-buyers-arrive')).not.toBeInTheDocument();
  });

  it('sends a visitor to sign up, to come back to the sell form', async () => {
    await renderPage(CLOSED);
    const buttons = within(screen.getByTestId('sell-page')).getAllByRole('link', {
      name: 'Start selling',
    });
    expect(buttons.length).toBe(2);
    buttons.forEach(b => expect(b.getAttribute('href')).toBe('/signup'));
  });

  it('sends a signed-in member straight to the sell form', async () => {
    await renderPage({ ...CLOSED, ...SIGNED_IN });
    const buttons = within(screen.getByTestId('sell-page')).getAllByRole('link', {
      name: 'Start selling',
    });
    expect(buttons.length).toBe(2);
    buttons.forEach(b => expect(b.getAttribute('href')).toBe('/l/new'));
  });

  it('mentions Snap and list and eBay import only when they are on', async () => {
    await renderPage(CLOSED);
    expect(screen.queryByTestId('sell-page-snap')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sell-page-import')).not.toBeInTheDocument();
    expect(screen.queryByText('Faster ways to list')).not.toBeInTheDocument();
  });

  it('explains eBay import and Snap and list when the server says they work', async () => {
    await renderPage({ ...CLOSED, ...TOOLS });
    expect(screen.getByTestId('sell-page-snap')).toHaveTextContent('Snap and list');
    const importCard = screen.getByTestId('sell-page-import');
    expect(importCard).toHaveTextContent('Bring your eBay listings');
    expect(importCard).toHaveTextContent(/CSV/);
    expect(importCard).toHaveTextContent(/draft/);
    expect(importCard).toHaveTextContent(/your own listings only/i);
    // The import tool stays behind login: a visitor makes an account first
    expect(within(importCard).getByRole('link')).toHaveAttribute('href', '/signup');
  });

  it('takes a signed-in member straight to the import tool', async () => {
    await renderPage({ ...CLOSED, ...TOOLS, ...SIGNED_IN });
    const importCard = screen.getByTestId('sell-page-import');
    expect(within(importCard).getByRole('link')).toHaveAttribute('href', '/import-listings');
  });

  it('shows each tool on its own when only one is on', async () => {
    await renderPage({ ...CLOSED, capeswapSellTools: { tools: { snap: false, import: true } } });
    expect(screen.queryByTestId('sell-page-snap')).not.toBeInTheDocument();
    expect(screen.getByTestId('sell-page-import')).toBeInTheDocument();
  });

  it('explains the ranks with the numbers the site uses, and links to the badges page', async () => {
    await renderPage(CLOSED);
    const ranks = screen.getByTestId('sell-page-ranks');
    expect(ranks).toHaveTextContent('Rookie');
    expect(ranks).toHaveTextContent(/Hero.*10.*95%/);
    expect(ranks).toHaveTextContent(/Legend.*100.*98%/);
    expect(within(ranks).getByRole('link')).toHaveAttribute('href', '/badges');
  });

  it('says that shipping is US only while US-only shipping is on', async () => {
    await renderPage({ ...CLOSED, capeswapLaunchBasics: { switches: { usOnly: true } } });
    expect(screen.getByTestId('sell-page-us-only')).toHaveTextContent('United States only');
  });

  it('adds the sealed item line only while sealed item protection is on', async () => {
    await renderPage(CLOSED);
    expect(screen.queryByTestId('sell-page-sealed-line')).not.toBeInTheDocument();
  });

  it('adds the sealed item line while sealed item protection is on', async () => {
    await renderPage({ ...CLOSED, ...SEALED });
    expect(screen.getByTestId('sell-page-sealed-line')).toHaveTextContent('unboxing video');
  });

  it('explains seller badges with the real rule, not the retired Trusted Seller badge', async () => {
    await renderPage(CLOSED);
    expect(screen.getByRole('heading', { name: 'Seller badges' })).toBeInTheDocument();
    expect(
      screen.getByText('Truth Teller and Speedster need at least 5 completed sales.')
    ).toBeInTheDocument();
    expect(screen.getByTestId('sell-page')).not.toHaveTextContent('Trusted Seller');
  });

  it('links to the fees page and the seller help page', async () => {
    await renderPage(CLOSED);
    expect(screen.getByRole('link', { name: 'See all fees' }).getAttribute('href')).toBe('/p/fees');
    expect(screen.getByRole('link', { name: 'Seller help' }).getAttribute('href')).toBe(
      '/help/sellers'
    );
  });

  // Anti-swap round 2 (ANTI_SWAP_PLUS)
  it('adds the anti-swap promises and US-only shipping only while ANTI_SWAP_PLUS is on', async () => {
    const ANTI_SWAP = { capeswapSealed: { sealed: { on: true, antiSwap: true } } };
    await renderPage({ ...CLOSED, ...ANTI_SWAP });
    expect(screen.getByTestId('sell-page-anti-swap-inspect')).toHaveTextContent(
      'You inspect every return before any refund.'
    );
    expect(screen.getByTestId('sell-page-anti-swap-swapped')).toHaveTextContent(
      'Swapped returns are denied'
    );
    expect(screen.getByTestId('sell-page-anti-swap-trusted')).toHaveTextContent('$150 or more');
    expect(screen.getByTestId('sell-page-us-only')).toHaveTextContent('United States only');
  });

  it('leaves them out while ANTI_SWAP_PLUS is off', async () => {
    await renderPage({ ...CLOSED, ...SEALED });
    expect(screen.queryByTestId('sell-page-anti-swap-inspect')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sell-page-us-only')).not.toBeInTheDocument();
  });

  it('never names a word the site must not say about items or sellers', async () => {
    await renderPage({ ...CLOSED, ...SEALED });
    const text = screen.getByTestId('sell-page').textContent.toLowerCase();
    ['authentic', 'verified', 'official', 'licensed', 'guaranteed'].forEach(word =>
      expect(text).not.toContain(word)
    );
  });

  it('gives a signed-in member the sell form link once the page wakes up in the browser', async () => {
    // The server draws every page signed out; the browser's first draw already knows the member.
    // When only a link's address differs, React keeps the server's link and never repairs it.
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const page = state => (
      <TestProvider initialState={state} messages={messages}>
        <AtSellPage>
          <SellPage />
        </AtSellPage>
      </TestProvider>
    );
    const container = document.createElement('div');
    container.innerHTML = renderToString(page(CLOSED));
    document.body.appendChild(container);
    const recoverableErrors = [];
    let root;
    await act(async () => {
      root = hydrateRoot(container, page({ ...CLOSED, ...SIGNED_IN }), {
        onRecoverableError: e => recoverableErrors.push(e),
      });
    });
    const hrefs = within(container.querySelector('[data-testid="sell-page"]'))
      .getAllByRole('link', { name: 'Start selling' })
      .map(a => a.getAttribute('href'));
    expect(hrefs).toEqual(['/l/new', '/l/new']);
    expect(recoverableErrors).toEqual([]);
    act(() => root.unmount());
    container.remove();
    consoleError.mockRestore();
  });
});
