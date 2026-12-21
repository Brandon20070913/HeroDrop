/**
 * Trust rebuild (3-1, 3-4, 1-5): the seller's badges and numbers, read only from what the
 * server job saved in the seller's metadata.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createUser } from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import en from '../../translations/en.json';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';

import { MemberSince, SellerBadgeRow, SellerBadgeRules, SellerNumbers } from './SellerTrust';

const { screen, within } = testingLibrary;

const notEarned = (have, need, note) => ({ earned: false, have, need, note });
const EARNED = { earned: true, have: null, need: null, note: null };

const sellerWith = sellerTrust =>
  createUser('seller-1', {
    createdAt: new Date(Date.UTC(2017, 4, 1)),
    profile: { displayName: 'vaultkid', metadata: sellerTrust ? { sellerTrust } : {} },
  });

const busySeller = {
  sales: 48,
  positivePercent: 98,
  positiveOf: 20,
  reviewCount: 19,
  shipDays: 1,
  shipOrders: 20,
  claims90: 0,
  newSeller: false,
  // Sharetribe sends keys sorted: the page uses the config's order
  badges: {
    'fan-favorite': notEarned(19, 20, 'reviews'),
    'id-verified': EARNED,
    'on-patrol': EARNED,
    speedster: EARNED,
    'team-up': notEarned(2, 3, 'repeat-buyers'),
    'truth-teller': EARNED,
  },
};

const newSeller = {
  sales: 1,
  positivePercent: null,
  positiveOf: 0,
  reviewCount: 0,
  shipDays: null,
  shipOrders: 0,
  claims90: 0,
  newSeller: true,
  badges: {
    'fan-favorite': notEarned(0, 20, 'reviews'),
    'id-verified': notEarned(null, null, 'unchecked'),
    'on-patrol': notEarned(1, 5, 'recent-sales'),
    speedster: notEarned(1, 5, 'sales'),
    'team-up': notEarned(0, 3, 'repeat-buyers'),
    'truth-teller': notEarned(1, 5, 'sales'),
  },
};

const renderEn = ui => render(ui, { messages: en });

describe('Badge row', () => {
  it('shows each earned badge with its name and its plain meaning, in the config order', () => {
    renderEn(<SellerBadgeRow user={sellerWith(busySeller)} />);
    const names = screen.getAllByRole('listitem').map(li => li.textContent);
    // Each starts with its small sign (hidden from screen readers)
    expect(names).toEqual([
      '✓Truth TellerAccurate descriptions',
      // The ID badge is "ID checked" in every case, with no meaning line
      'IDID checked',
      '⚡SpeedsterFast shipper',
      '◎On PatrolActive seller',
    ]);
    expect(screen.queryByText(/CapeSwap Guarantee/)).not.toBeInTheDocument();
  });

  it('a new seller with no badges gets "New seller" and the Guarantee note', () => {
    renderEn(<SellerBadgeRow user={sellerWith(newSeller)} />);
    expect(screen.getByText('Origin Story')).toBeInTheDocument();
    expect(screen.getByText('New seller')).toBeInTheDocument();
    expect(screen.getByText(/covered by the CapeSwap Guarantee/)).toBeInTheDocument();
  });

  it('draws nothing while nothing is saved, and never the Marvel names', () => {
    const { container } = renderEn(<SellerBadgeRow user={sellerWith(null)} />);
    expect(container).toBeEmptyDOMElement();
    const badgeWords = Object.entries(en)
      .filter(([key]) => key.startsWith('HeroDrop.sellerBadges.'))
      .map(([, value]) => value)
      .join(' ');
    const marvel = [
      'Captain America',
      'Quicksilver',
      'S.H.I.E.L.D',
      'Spider-Man',
      'Avenger',
      'Groot',
    ];
    marvel.forEach(name => expect(badgeWords).not.toContain(name));
  });

  it('never says "verified" about a seller, in any badge words', () => {
    const sellerBadgeWords = Object.entries(en)
      .filter(([key]) => key.startsWith('HeroDrop.sellerBadges.') || key.includes('idChecked'))
      .map(([, value]) => value)
      .join(' ');
    expect(sellerBadgeWords).not.toMatch(/verified/i);
    expect(configCapeSwapSellerHelp.idBadgeLine).not.toMatch(/verified/i);
  });
});

describe('Four numbers', () => {
  it('shows sales, % positive of the last 20, days to ship and claims in 90 days', () => {
    renderEn(<SellerNumbers user={sellerWith(busySeller)} />);
    const tiles = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(tiles).toEqual([
      '48sales',
      '98%positive (last 20)',
      '1 dayavg. to ship',
      '0claims in 90 days',
    ]);
  });

  it('says why a number is missing instead of making one up', () => {
    renderEn(<SellerNumbers user={sellerWith(newSeller)} />);
    const tiles = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(tiles).toEqual([
      '1sale',
      '–no reviews yet',
      '–no shipped sales yet',
      '0claims in 90 days',
    ]);
  });

  it('shows a dash, never "0 days", for a seller with no sales yet (fix round 3)', () => {
    // As saved on Dev for Test123: one shipped order that never became a sale
    const noSales = { ...newSeller, sales: 0, shipDays: 0, shipOrders: 1 };
    renderEn(<SellerNumbers user={sellerWith(noSales)} />);
    const tiles = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(tiles).toContain('–no shipped sales yet');
    expect(tiles.filter(tile => /avg\. to ship/.test(tile))).toEqual([]);
  });

  it('shows a dash when no shipped order is counted, and the days once there is one', () => {
    const none = { ...busySeller, shipDays: 0, shipOrders: 0 };
    renderEn(<SellerNumbers user={sellerWith(none)} />);
    expect(screen.getByText('no shipped sales yet')).toBeInTheDocument();
  });

  it('keeps the days for a seller with sales and shipped orders, also from older saved data', () => {
    const older = { ...busySeller };
    delete older.shipOrders;
    renderEn(<SellerNumbers user={sellerWith(older)} />);
    expect(screen.getByText('avg. to ship')).toBeInTheDocument();
    expect(screen.getByText('1 day')).toBeInTheDocument();
  });

  it('draws nothing while nothing is saved', () => {
    const { container } = renderEn(<SellerNumbers user={sellerWith(null)} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('3-4 How this seller earned their badges', () => {
  it('the seller sees all six with their rule; earned ones say so, the others show progress', () => {
    renderEn(<SellerBadgeRules user={sellerWith(busySeller)} showProgress />);
    expect(
      screen.getByRole('heading', { name: 'How this seller earned their badges' })
    ).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(6);
    expect(within(rows[0]).getByText('Earned')).toBeInTheDocument();
    expect(
      within(rows[0]).getByText(
        'No "not as described" claims in the last 20 paid orders. Needs at least 5 completed sales.'
      )
    ).toBeInTheDocument();
    // Fan Favorite: "19 of 20" from the job's own numbers
    expect(within(rows[4]).getByText(/19 of 20 reviews needed/)).toBeInTheDocument();
    expect(within(rows[4]).queryByText('Earned')).not.toBeInTheDocument();
    expect(within(rows[5]).getByText(/2 of 3 needed/)).toBeInTheDocument();
  });

  it('rules follow the numbers in the config', () => {
    const before = configCapeSwapTrust.sellerBadges.onPatrolSales;
    configCapeSwapTrust.sellerBadges.onPatrolSales = 7;
    try {
      renderEn(<SellerBadgeRules user={sellerWith(busySeller)} />);
      expect(
        screen.getByText('7 or more completed sales in the last 30 days.')
      ).toBeInTheDocument();
    } finally {
      configCapeSwapTrust.sellerBadges.onPatrolSales = before;
    }
  });

  it('a new seller sees what each badge still needs', () => {
    renderEn(<SellerBadgeRules user={sellerWith(newSeller)} showProgress />);
    expect(screen.queryByText('Earned')).not.toBeInTheDocument();
    expect(screen.getByText(/Not checked yet/)).toBeInTheDocument();
    expect(screen.getAllByText(/1 of 5 sales needed/)).toHaveLength(2);
  });

  it('names the ID badge "ID checked" and says "ID not confirmed yet" until Stripe confirms it', () => {
    const notConfirmed = {
      ...newSeller,
      badges: { ...newSeller.badges, 'id-verified': notEarned(null, null, 'not-verified') },
    };
    renderEn(<SellerBadgeRules user={sellerWith(notConfirmed)} showProgress />);
    const idRow = screen.getByText('ID checked').closest('li');
    expect(within(idRow).getByText(/ID not confirmed yet/)).toBeInTheDocument();
    expect(
      within(idRow).getByText(
        'Identity confirmed through Stripe, the payment company that pays sellers.'
      )
    ).toBeInTheDocument();
    expect(idRow.textContent).not.toMatch(/verified|Secret Identity/i);
  });

  it('visitors see only the earned badges, with no progress (Rival Radar fixes)', () => {
    renderEn(<SellerBadgeRules user={sellerWith(busySeller)} />);
    const rows = screen.getAllByRole('listitem');
    expect(
      rows.map(
        row => within(row).getByText(/Truth Teller|ID checked|Speedster|On Patrol/).textContent
      )
    ).toEqual(['Truth Teller', 'ID checked', 'Speedster', 'On Patrol']);
    rows.forEach(row => expect(within(row).getByText('Earned')).toBeInTheDocument());
    expect(screen.queryByText(/needed|Not earned yet/)).not.toBeInTheDocument();
    expect(screen.queryByText('Fan Favorite')).not.toBeInTheDocument();
  });

  it('visitors see nothing for a seller with no badges yet', () => {
    const { container } = renderEn(<SellerBadgeRules user={sellerWith(newSeller)} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws nothing while the badges switch is off', () => {
    const before = configCapeSwapTrust.switches.sellerBadges;
    configCapeSwapTrust.switches.sellerBadges = false;
    try {
      const { container } = renderEn(<SellerBadgeRules user={sellerWith(busySeller)} />);
      expect(container).toBeEmptyDOMElement();
    } finally {
      configCapeSwapTrust.switches.sellerBadges = before;
    }
  });
});

describe('Member since', () => {
  it('writes the month and year the member joined', () => {
    renderEn(<MemberSince user={sellerWith(null)} />);
    expect(screen.getByText('Member since May 2017')).toBeInTheDocument();
  });
});
