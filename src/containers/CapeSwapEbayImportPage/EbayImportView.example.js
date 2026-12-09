/**
 * CapeSwap AI: Import your listings, for the style guide. Nothing here calls the AI, and
 * CapeSwap never contacts eBay.
 */
import React from 'react';
import { types as sdkTypes } from '../../util/sdkLoader';

import { FormattedMessage } from '../../util/reactIntl';

import EbayImportView from './EbayImportView';
import css from './CapeSwapEbayImportPage.module.css';

const { Money } = sdkTypes;
const noop = () => {};

const fieldLabels = { universe: 'Universe', condition: 'Condition' };

const drafts = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    title: 'LEGO Star Wars 75192 Millennium Falcon UCS',
    price: new Money(84999, 'USD'),
    ebayPrice: { amount: 849.99, currency: 'USD' },
    ebayQuantity: null,
    toFix: ['photos', 'condition', 'price'],
  },
  {
    id: '00000000-0000-0000-0000-000000000002',
    title: 'Hot Toys Iron Man Mark III 1/6 scale figure',
    price: null,
    ebayPrice: { amount: 320, currency: 'GBP' },
    ebayQuantity: null,
    toFix: ['photos', 'condition', 'setPrice', 'field:condition'],
  },
  {
    id: '00000000-0000-0000-0000-000000000003',
    title: 'Harry Potter Noble Collection Elder Wand in box',
    price: new Money(4500, 'USD'),
    ebayPrice: { amount: 45, currency: 'USD' },
    ebayQuantity: 2,
    toFix: ['photos', 'condition', 'price', 'category', 'description'],
  },
  {
    id: '00000000-0000-0000-0000-000000000004',
    title: 'Funko Pop Disney Stitch 159',
    price: new Money(1800, 'USD'),
    ebayPrice: { amount: 18, currency: 'USD' },
    ebayQuantity: null,
    toFix: [],
  },
];

// The page column and title, as on the page itself
const ImportPage = props => (
  <div className={css.content}>
    <header className={css.header}>
      <h1 className={css.title}>
        <FormattedMessage id="HeroDrop.ai.import.title" />
      </h1>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.ai.import.intro" />
      </p>
    </header>
    <EbayImportView {...props} />
  </div>
);

const view = props => ({
  component: ImportPage,
  props: {
    phase: 'pick',
    fieldLabels,
    onPickFile: noop,
    onStart: noop,
    onRetry: noop,
    onReset: noop,
    ...props,
  },
  group: 'CapeSwap AI',
});

export const EbayImportStart = view({});

// A file is chosen, but "Make drafts" waits for the tick
export const EbayImportFileChosen = view({ file: { name: 'active-listings-2026-12-06.csv' } });

// File chosen and the box ticked: "Make drafts" works
export const EbayImportReady = view({
  file: { name: 'active-listings-2026-12-06.csv' },
  confirmed: true,
});

export const EbayImportRefused = view({
  file: { name: 'orders.csv' },
  confirmed: true,
  readError: 'HeroDrop.ai.error.badFile',
});

export const EbayImportWorking = view({ phase: 'working', progress: { done: 20, total: 57 } });

export const EbayImportDone = view({
  phase: 'done',
  readInfo: { rows: 200, rowsInFile: 236, truncated: true },
  result: {
    created: 9,
    skipped: [
      { row: 4, title: 'Pokemon Charizard holo card', reason: 'not-allowed' },
      { row: 7, title: 'Vintage toy lot from the attic', reason: 'unclear' },
    ],
  },
  drafts,
});

export const EbayImportStopped = view({
  phase: 'done',
  result: { created: 20, skipped: [] },
  stopped: { messageId: 'HeroDrop.ai.error.timeout', done: 20, total: 57, canRetry: true },
  drafts: drafts.slice(0, 2),
  moreDrafts: true,
});

export const EbayImportOff = view({ phase: 'off' });
