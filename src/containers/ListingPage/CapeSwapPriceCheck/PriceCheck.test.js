/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the answer by the price and the rest of Price
 * Check in the buy box. Every sale, listing and price here is made up for the test only.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { renderToString } from 'react-dom/server';

import {
  renderWithProviders as render,
  testingLibrary,
  TestProvider,
} from '../../../util/testHelpers';
import { types as sdkTypes } from '../../../util/sdkLoader';
import messages from '../../../translations/en.json';
import {
  usePriceCheck,
  usePriceCheckOn,
  priceCheckLabelOf,
  clearPriceCheckForTests,
} from '../../../util/capeswapPriceCheck';
import configHeroDropHelp from '../../../config/configHeroDropHelp';
import { withSwitchQuestions } from '../../../util/capeswapHelpQuestions';
import { linkTargetsOf } from '../../CustomerServicePage/CustomerServicePage.helpers';

import PriceCheckSummary from './PriceCheckSummary';
import PriceCheckDetails from './PriceCheckDetails';

const { screen, userEvent, waitFor, within } = testingLibrary;
const { Money } = sdkTypes;

const ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };
const OFF = { capeswapBuying: { switches: { buyerPriceCheck: false } } };
const BANNED = ['authentic', 'verified', 'official', 'licensed', 'guaranteed real'];

// Six sales of the same item: the middle price is $50
const ANSWER = {
  ok: true,
  available: true,
  matched: true,
  graded: false,
  days: 365,
  compare: { count: 6, middle: 5000, low: 4000, high: 6500, from: '2026-03-04', to: '2026-12-01' },
  lastSold: [
    { soldOn: '2026-12-01', amount: 5500, facts: { condition: 'very-good', box: 'sealed' } },
    { soldOn: '2026-11-20', amount: 6500, facts: { condition: 'like-new' } },
    { soldOn: '2026-11-02', amount: 4000, facts: { condition: 'good' } },
    { soldOn: '2026-10-15', amount: 4800, facts: {} },
    { soldOn: '2026-09-09', amount: 5200, facts: { condition: 'very-good' } },
  ],
  suggested: { low: 4800, high: 5500, count: 6 },
  active: {
    count: 3,
    lowest: 4500,
    search: { pub_categoryLevel1: 'comics', pub_itemNumber: '300,#300' },
  },
  retail: null,
  history: [{ on: '2026-12-10', from: 6000, to: 5200 }, { on: '2026-11-01', from: 6500, to: 6000 }],
  hearts: 4,
};
const FEW = { ...ANSWER, compare: null, suggested: null, lastSold: ANSWER.lastSold.slice(0, 2) };
const NOTHING = {
  ...ANSWER,
  matched: false,
  compare: null,
  suggested: null,
  lastSold: [],
  active: null,
  history: [],
  hearts: null,
};

const summary = (data, priceCents, ready = true) =>
  render(<PriceCheckSummary ready={ready} data={data} priceCents={priceCents} />, { messages });

describe('Price Check by the price (Build 5)', () => {
  it('says "In line with recent sales" within 10% of the middle price, with the numbers', () => {
    summary(ANSWER, 5200);
    const block = screen.getByTestId('capeswap-price-check-summary');
    expect(block).toHaveTextContent('Price Check');
    expect(block).toHaveTextContent('In line with recent sales');
    expect(block).toHaveTextContent('6 sales');
    expect(block).toHaveTextContent('Middle price $50 · Low $40 · High $65 · Mar 2026 to Dec 2026');
  });

  it('says "Below recent sales" and "Above recent sales" past 10%', () => {
    const { unmount } = summary(ANSWER, 4400);
    expect(screen.getByTestId('capeswap-price-check-label')).toHaveTextContent(
      'Below recent sales'
    );
    unmount();
    summary(ANSWER, 5600);
    expect(screen.getByTestId('capeswap-price-check-label')).toHaveTextContent(
      'Above recent sales'
    );
  });

  it('counts exactly 10% under or over the middle price as in line', () => {
    expect(priceCheckLabelOf(ANSWER, 4500)).toEqual('inLine');
    expect(priceCheckLabelOf(ANSWER, 5500)).toEqual('inLine');
    expect(priceCheckLabelOf(ANSWER, 4499)).toEqual('below');
    expect(priceCheckLabelOf(ANSWER, 5501)).toEqual('above');
  });

  it('gives no label with fewer than 3 sales, and never a made-up number', () => {
    summary(FEW, 5200);
    const block = screen.getByTestId('capeswap-price-check-summary');
    expect(block).toHaveTextContent('Not enough CapeSwap sales yet to compare');
    expect(block).not.toHaveTextContent('recent sales');
    expect(block).not.toHaveTextContent('Middle price');
    expect(block).not.toHaveTextContent('$');
    expect(screen.queryByTestId('capeswap-price-check-stats')).not.toBeInTheDocument();
    expect(priceCheckLabelOf(FEW, 5200)).toBeNull();
  });

  it('gives no label without a price to compare, or for a listing with no answers to match', () => {
    expect(priceCheckLabelOf(ANSWER, null)).toBeNull();
    expect(priceCheckLabelOf(ANSWER, 0)).toBeNull();
    expect(priceCheckLabelOf(NOTHING, 5000)).toBeNull();
    expect(priceCheckLabelOf(null, 5000)).toBeNull();
  });

  it('says it is checking while the answer is on its way, never an empty box', () => {
    summary(null, 5200, false);
    const waiting = screen.getByTestId('capeswap-price-check-summary');
    expect(waiting).toHaveTextContent('Price Check');
    expect(waiting).toHaveTextContent('Checking CapeSwap sales…');
    expect(waiting).not.toHaveTextContent('Not enough');
    expect(waiting).not.toHaveTextContent('No past sales');
  });

  // Rival Radar fixes, round 1: no empty box when the answer fails to load
  it('leaves the whole block out when the answer failed to load', () => {
    summary(null, 5200, true);
    expect(screen.queryByTestId('capeswap-price-check-summary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-price-check-label')).not.toBeInTheDocument();
  });

  it('says there are no past sales yet when the item has never sold', () => {
    summary(NOTHING, 5200);
    const block = screen.getByTestId('capeswap-price-check-summary');
    expect(block).toHaveTextContent('Price Check');
    expect(block).toHaveTextContent(
      'No past sales for this item yet. Prices will show here as sales happen.'
    );
    expect(block).not.toHaveTextContent('Not enough');
    expect(block).not.toHaveTextContent('$');
  });

  it('writes one month when every sale is in the same month', () => {
    summary(
      { ...ANSWER, compare: { ...ANSWER.compare, count: 3, from: '2026-12-01', to: '2026-12-09' } },
      5000
    );
    expect(screen.getByTestId('capeswap-price-check-stats')).toHaveTextContent(
      'High $65 · Dec 2026'
    );
    expect(screen.getByTestId('capeswap-price-check-label')).toHaveTextContent('3 sales');
  });
});

const details = (data, options = {}) =>
  render(
    <PriceCheckDetails
      ready={options.ready !== false}
      data={data}
      price={new Money(5200, 'USD')}
      publicData={options.publicData || {}}
      listingFields={[]}
    />,
    { messages, initialState: options.initialState }
  );

describe('Price Check details in the buy box (Build 5)', () => {
  it('lists the parts in order: last sold, others for sale now, price history', async () => {
    const user = userEvent.setup();
    details(ANSWER);
    const root = screen.getByTestId('capeswap-price-check');
    const toggle = screen.getByRole('button', { name: 'Price Check details' });
    // Closed until someone opens it (jsdom has no tall desktop screen)
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const headings = within(root)
      .getAllByRole('heading', { level: 3 })
      .map(h => h.textContent);
    expect(headings).toEqual([
      'Last sold on CapeSwap',
      'Others for sale now',
      "This listing's price history",
    ]);

    const lastSold = screen.getByTestId('capeswap-price-check-last-sold');
    const rows = within(lastSold).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('$55');
    expect(rows[0]).toHaveTextContent('Very Good');
    expect(rows[0]).toHaveTextContent('Dec 1, 2026');
    // A sale without a condition still shows its price and day
    expect(rows[3]).toHaveTextContent('$48');
    expect(rows[3]).toHaveTextContent('Oct 15, 2026');

    const active = screen.getByTestId('capeswap-price-check-active');
    expect(active).toHaveTextContent('$45');
    const link = within(active).getByRole('link');
    expect(link.getAttribute('href')).toContain('/s?');
    expect(link.getAttribute('href')).toContain('pub_categoryLevel1=comics');
    expect(link.getAttribute('href')).toContain('pub_itemNumber=');

    const history = within(screen.getByTestId('capeswap-price-check-history')).getAllByRole(
      'listitem'
    );
    expect(history).toHaveLength(2);
    expect(history[0]).toHaveTextContent('Dec 10, 2026');
    expect(history[0]).toHaveTextContent('$60');
    expect(history[0]).toHaveTextContent('$52');
  });

  it('never lists more than the 5 sales the server sent, and leaves empty parts out', () => {
    details({ ...FEW, active: null, history: [] });
    expect(
      within(screen.getByTestId('capeswap-price-check-last-sold')).getAllByRole('listitem')
    ).toHaveLength(2);
    expect(screen.queryByTestId('capeswap-price-check-active')).not.toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-price-check-history')).not.toBeInTheDocument();
    expect(screen.queryByTestId('capeswap-price-check-retail')).not.toBeInTheDocument();
  });

  it('shows "N collectors hearted this" only when the server sent a count', () => {
    const { unmount } = details(ANSWER);
    expect(screen.getByTestId('capeswap-price-check-hearts')).toHaveTextContent(
      '4 collectors hearted this'
    );
    unmount();
    details({ ...ANSWER, hearts: null });
    expect(screen.queryByTestId('capeswap-price-check-hearts')).not.toBeInTheDocument();
  });

  it('always shows the small print with the link to "How Price Check works"', () => {
    details(NOTHING);
    const root = screen.getByTestId('capeswap-price-check');
    expect(root).toHaveTextContent('Based on CapeSwap sales. Not an appraisal.');
    const link = within(root).getByRole('link', { name: 'How Price Check works' });
    expect(link).toHaveAttribute('href', '/customer-service#price-check');
    // Nothing to open: no panel
    expect(screen.queryByRole('button', { name: 'Price Check details' })).not.toBeInTheDocument();
  });

  it('shows Retail Check in the panel when the seller added a retail price', async () => {
    const user = userEvent.setup();
    details(
      { ...NOTHING },
      {
        publicData: { retailPrice: 4000, releaseYear: 2019 },
        initialState: { capeswapFirsts: { switches: { retailCheck: true } } },
      }
    );
    await user.click(screen.getByRole('button', { name: 'Price Check details' }));
    const retail = screen.getByTestId('capeswap-price-check-retail');
    expect(within(retail).getByRole('heading', { level: 3 })).toHaveTextContent('Retail Check');
    expect(retail).toHaveTextContent('$40');
  });

  it('shows nothing until the server answers, and nothing when it has nothing to say', () => {
    const { unmount } = details(null, { ready: false });
    expect(screen.queryByTestId('capeswap-price-check')).not.toBeInTheDocument();
    unmount();
    details(null);
    expect(screen.queryByTestId('capeswap-price-check')).not.toBeInTheDocument();
  });

  it('never uses a word the site must not say about an item', async () => {
    const user = userEvent.setup();
    details(ANSWER);
    await user.click(screen.getByRole('button', { name: 'Price Check details' }));
    const text = screen.getByTestId('capeswap-price-check').textContent.toLowerCase();
    BANNED.forEach(word => expect(text).not.toContain(word));
  });

  it('draws the same thing on the server and in the browser before the answer', () => {
    const html = renderToString(
      <TestProvider messages={messages} initialState={ON}>
        <PriceCheckSummary ready={false} data={null} priceCents={5000} />
        <PriceCheckDetails ready={false} data={null} publicData={{}} listingFields={[]} />
      </TestProvider>
    );
    expect(html).toContain('capeswap-price-check-summary');
    expect(html).toContain('Checking CapeSwap sales…');
    expect(html).not.toContain('Not enough');
    expect(html).not.toContain('price-check-body');
  });
});

// A small page part that asks for a listing's Price Check, as the listing page does
const Probe = ({ listingId }) => {
  const on = usePriceCheckOn();
  const { ready, data } = usePriceCheck(listingId);
  return (
    <p data-testid="probe">
      {on ? 'on' : 'off'}|{ready ? 'ready' : 'waiting'}|
      {data ? data.compare?.count ?? 'none' : 'nothing'}
    </p>
  );
};

describe('asking the server for Price Check (Build 5)', () => {
  afterEach(() => {
    delete window.fetch;
    clearPriceCheckForTests();
  });

  it('never asks while the switch is off', async () => {
    window.fetch = jest.fn();
    render(<Probe listingId="11111111-1111-4111-8111-111111111111" />, {
      messages,
      initialState: OFF,
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('off|ready|nothing'));
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('asks once per listing while the switch is on, and shares the answer', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(ANSWER) })
    );
    render(
      <>
        <Probe listingId="11111111-1111-4111-8111-111111111111" />
        <Probe listingId="11111111-1111-4111-8111-111111111111" />
      </>,
      { messages, initialState: ON }
    );
    await waitFor(() =>
      screen.getAllByTestId('probe').forEach(p => expect(p).toHaveTextContent('on|ready|6'))
    );
    expect(window.fetch).toHaveBeenCalledTimes(1);
    expect(window.fetch.mock.calls[0][0]).toContain(
      '/api/capeswap/price-check?listingId=11111111-1111-4111-8111-111111111111'
    );
  });

  it('shows nothing when the server says it is not available or fails', async () => {
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, available: false }) })
    );
    const { unmount } = render(<Probe listingId="22222222-2222-4222-8222-222222222222" />, {
      messages,
      initialState: ON,
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('on|ready|nothing'));
    unmount();
    clearPriceCheckForTests();
    window.fetch = jest.fn(() => Promise.reject(new Error('offline')));
    render(<Probe listingId="22222222-2222-4222-8222-222222222222" />, {
      messages,
      initialState: ON,
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('on|ready|nothing'));
  });
});

describe('"How does Price Check work?" on the Customer Service page (Build 5)', () => {
  const entry = configHeroDropHelp.switchQuestions.find(q => q.question.id === 'price-check');

  it('joins the Buying topic only while the switch is on', () => {
    const on = withSwitchQuestions(
      configHeroDropHelp.topics,
      configHeroDropHelp.switchQuestions,
      id => id === 'buyerPriceCheck'
    );
    const off = withSwitchQuestions(
      configHeroDropHelp.topics,
      configHeroDropHelp.switchQuestions,
      () => false
    );
    const buying = topics => topics.find(t => t.id === 'buying').questions.map(q => q.id);
    expect(buying(on)).toContain('price-check');
    expect(buying(on).slice(-1)).toEqual(['price-check']);
    expect(buying(off)).not.toContain('price-check');
    expect(off).toBe(configHeroDropHelp.topics);
  });

  it('has an address no other question uses, and links that exist', () => {
    const others = configHeroDropHelp.topics.flatMap(t => t.questions.map(q => q.id));
    expect(others).not.toContain(entry.question.id);
    const targets = linkTargetsOf(entry.question.answer);
    expect(targets.length).toBeGreaterThan(0);
    targets.forEach(target => {
      const known = target.startsWith('#')
        ? others.includes(target.slice(1))
        : target === 'email' || !!configHeroDropHelp.links[target];
      expect(known).toBe(true);
    });
  });

  it('says what it is based on and that it is not an appraisal, without a banned word', () => {
    const text = JSON.stringify(entry.question).toLowerCase();
    expect(text).toContain('not an appraisal');
    expect(text).toContain('completed capeswap sales');
    expect(text).toContain('12 months');
    BANNED.forEach(word => expect(text).not.toContain(word));
  });
});
