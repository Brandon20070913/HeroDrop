/**
 * @jest-environment node
 */

// HeroDrop: the inbox row must render on the server, where there is no browser window.
// This test renders it the way the server does.

import React from 'react';
import ReactDOMServer from 'react-dom/server';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import { LINE_ITEM_ITEM } from '../../util/types';
import {
  createUser,
  createImage,
  createListing,
  createTransaction,
  fakeIntl,
} from '../../util/testData';
import { TestProvider } from '../../util/testHelpers';
import { TX_TRANSITION_ACTOR_PROVIDER, getProcess } from '../../transactions/transaction';

import { getStateData } from './InboxPage.stateData';
import { InboxItem } from './InboxPage';

const { Money } = sdkTypes;

describe('Inbox row - node environment', () => {
  it('renders on the server without a browser window', () => {
    expect(typeof window).toEqual('undefined');

    const transitions = getProcess('default-purchase').transitions;
    const listing = createListing(
      'listing-photo',
      { publicData: { listingType: 'sell-bikes', transactionProcessAlias: 'default-purchase' } },
      { images: [createImage('photo1')] }
    );
    const tx = createTransaction({
      id: 'id-server-row',
      customer: createUser('customer'),
      provider: createUser('provider'),
      listing,
      processName: 'default-purchase',
      processVersion: 1,
      lastTransition: transitions.CONFIRM_PAYMENT,
      lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
      lineItems: [
        {
          code: LINE_ITEM_ITEM,
          includeFor: ['customer', 'provider'],
          quantity: new Decimal(1),
          unitPrice: new Money(1000, 'USD'),
          lineTotal: new Money(1000, 'USD'),
          reversal: false,
        },
      ],
    });
    const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;

    const html = ReactDOMServer.renderToString(
      <TestProvider>
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={getStateData({ transaction: tx, transactionRole })}
          isBooking={false}
          isPurchase={true}
          stockType="oneItem"
        />
      </TestProvider>
    );

    expect(html).toContain('href="/sale/id-server-row"');
    expect(html).toContain('listing-photo title');
    expect(html).toContain('customer display name');
    expect(html).toContain('dateTime="2022-01-15T00:00:00.000Z"');
    expect(html).toContain('<img');
    expect(html).toContain('notificationDot');
  });
});
