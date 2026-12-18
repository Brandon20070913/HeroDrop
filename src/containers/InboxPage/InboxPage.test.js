import React from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  LINE_ITEM_DAY,
  LINE_ITEM_HOUR,
  LINE_ITEM_ITEM,
  LINE_ITEM_NIGHT,
  LINE_ITEM_PROVIDER_COMMISSION,
} from '../../util/types';
import {
  createUser,
  createCurrentUser,
  createImage,
  createListing,
  fakeIntl,
  createTransaction,
  createBooking,
} from '../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import {
  TX_TRANSITION_ACTOR_CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER,
  getProcess,
} from '../../transactions/transaction';

import { getStateData } from './InboxPage.stateData';
import { isUnpaidOfferStep } from '../../util/capeswapOffersCore';
import InboxPage, { InboxItem } from './InboxPage';

const { Money } = sdkTypes;
const { screen, waitFor, within } = testingLibrary;
const noop = () => null;

const bookingTransitions = getProcess('default-booking')?.transitions;
// CapeSwap offers (Build 6): an offer that was not paid is not an order yet. It has no order
// page and no row on Purchases or Sales (it is on the Inbox's Offers tab), so the loops over
// "every step of an order" leave those steps out. They have their own tests further down.
const everyPurchaseTransition = getProcess('default-purchase')?.transitions;
const purchaseTransitions = Object.fromEntries(
  Object.entries(everyPurchaseTransition).filter(([, tr]) => !isUnpaidOfferStep(tr))
);
const inquiryTransitions = getProcess('default-inquiry')?.transitions;

describe('InboxPage', () => {
  const provider = createUser('provider');
  const customer = createUser('customer');
  const listing = createListing('listing1', {
    publicData: {
      listingType: 'sell-bikes',
      transactionProcessAlias: 'default-purchase',
      unitType: 'item',
    },
  });
  const booking = createBooking('booking1', {
    start: new Date(Date.UTC(2023, 5, 14)),
    end: new Date(Date.UTC(2023, 5, 16)),
  });
  const lineItemUnitTypeItem = {
    code: LINE_ITEM_ITEM,
    includeFor: ['customer', 'provider'],
    quantity: new Decimal(1),
    unitPrice: new Money(1000, 'USD'),
    lineTotal: new Money(1000, 'USD'),
    reversal: false,
  };
  const lineItemProviderCommission = {
    code: LINE_ITEM_PROVIDER_COMMISSION,
    includeFor: ['provider'],
    unitPrice: new Money(100 * -1, 'USD'),
    lineTotal: new Money(100 * -1, 'USD'),
    reversal: false,
  };

  const lineItems = [lineItemUnitTypeItem, lineItemProviderCommission];

  describe('with initial state in store', () => {
    const currentUserProvider = createCurrentUser('provider-user-id');
    const currentUserCustomer = createCurrentUser('customer-user-id');

    // ORDERS
    it('has tabs and inbox items for orders on InboxPage', async () => {
      const order1 = createTransaction({
        id: 'order1',
        lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 0, 15)),
        lineItems,
        availabilityType: 'oneSeat',
      });
      const order2 = createTransaction({
        id: 'order2',
        lastTransition: bookingTransitions.CONFIRM_PAYMENT,
        customer,
        provider,
        listing,
        booking,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems,
        availabilityType: 'oneSeat',
      });

      // We'll initialize the store with relevant data for Inbox
      const initialState = {
        InboxPage: {
          fetchInProgress: false,
          fetchOrdersOrSalesError: null,
          pagination: {
            page: 1,
            perPage: 1,
            totalItems: 2,
            totalPages: 2,
          },
          transactionRefs: [
            { id: order1.id, type: order1.type },
            { id: order2.id, type: order2.type },
          ],
        },
        marketplaceData: {
          entities: {
            booking: {
              booking1: booking,
            },
            transaction: {
              order1,
              order2,
            },
            user: {
              customer,
              provider,
            },
            listing: {
              listing1: listing,
            },
          },
        },
        user: {
          currentUser: currentUserProvider,
          currentUserHasListings: false,
          sendVerificationEmailInProgress: false,
        },
      };

      const ordersProps = {
        params: {
          tab: 'orders',
        },
        scrollingDisabled: false,
        onManageDisableScrolling: noop,
        sendVerificationEmailInProgress: false,
        onResendVerificationEmail: noop,
      };

      render(<InboxPage {...ordersProps} />, {
        initialState,
      });

      await waitFor(() => {
        // Has links to orders tab
        const ordersTabTitle = screen.getByRole('link', { name: 'HeroDrop.inbox.ordersTab' });
        expect(ordersTabTitle).toBeInTheDocument();
        expect(ordersTabTitle.getAttribute('href')).toContain('/inbox/orders');

        // Has links to sales tab
        const salesTabTitle = screen.getByRole('link', { name: 'HeroDrop.inbox.salesTab' });
        expect(salesTabTitle).toBeInTheDocument();
        expect(salesTabTitle.getAttribute('href')).toContain('/inbox/sales');

        // Has 2 items
        const items = screen.queryAllByRole('link', { name: /listing1/i });
        expect(items).toHaveLength(2);

        const item1 = items[0];
        expect(item1.getAttribute('href')).toContain('/order/order1');
        const status1 = within(item1).getByText('InboxPage.default-purchase.purchased.status');
        expect(status1).toBeInTheDocument();

        const item2 = items[1];
        expect(item2.getAttribute('href')).toContain('/order/order2');
        const status2 = within(item2).getByText('InboxPage.default-purchase.purchased.status');
        expect(status2).toBeInTheDocument();
      });
    });

    // SALES
    it('has tabs and inbox items for sales on InboxPage', async () => {
      const sale1 = createTransaction({
        id: 'sale1',
        lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
        customer,
        provider,
        listing,
        lastTransitionedAt: new Date(Date.UTC(2023, 0, 15)),
        lineItems,
      });
      const sale2 = createTransaction({
        id: 'sale2',
        lastTransition: bookingTransitions.CONFIRM_PAYMENT,
        customer,
        provider,
        listing,
        booking,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems,
      });
      // We'll initialize the store with relevant data for Inbox
      const initialState = {
        InboxPage: {
          fetchInProgress: false,
          fetchOrdersOrSalesError: null,
          pagination: {
            page: 1,
            perPage: 1,
            totalItems: 2,
            totalPages: 2,
          },
          transactionRefs: [{ id: sale1.id, type: sale1.type }, { id: sale2.id, type: sale2.type }],
        },
        marketplaceData: {
          entities: {
            transaction: {
              sale1,
              sale2,
            },
            user: {
              customer,
              provider,
            },
            listing: {
              listing1: listing,
            },
          },
        },
        user: {
          currentUser: currentUserCustomer,
          currentUserHasListings: false,
          sendVerificationEmailInProgress: false,
        },
      };

      const salesProps = {
        params: {
          tab: 'sales',
        },
        scrollingDisabled: false,
        onManageDisableScrolling: noop,
        sendVerificationEmailInProgress: false,
        onResendVerificationEmail: noop,
      };

      render(<InboxPage {...salesProps} />, {
        initialState,
      });

      await waitFor(() => {
        // Has links to orders tab
        const ordersTabTitle = screen.getByRole('link', { name: 'HeroDrop.inbox.ordersTab' });
        expect(ordersTabTitle).toBeInTheDocument();
        expect(ordersTabTitle.getAttribute('href')).toContain('/inbox/orders');

        // Has links to sales tab
        const salesTabTitle = screen.getByRole('link', { name: 'HeroDrop.inbox.salesTab' });
        expect(salesTabTitle).toBeInTheDocument();
        expect(salesTabTitle.getAttribute('href')).toContain('/inbox/sales');

        // Has 2 items
        const items = screen.queryAllByRole('link', { name: /listing1/i });
        expect(items).toHaveLength(2);

        const item1 = items[0];
        expect(item1.getAttribute('href')).toContain('/sale/sale1');
        const status1 = within(item1).getByText('InboxPage.default-purchase.purchased.status');
        expect(status1).toBeInTheDocument();

        const item2 = items[1];
        expect(item2.getAttribute('href')).toContain('/sale/sale2');
        const status2 = within(item2).getByText('InboxPage.default-purchase.purchased.status');
        expect(status2).toBeInTheDocument();
      });
    });
  });

  describe('InboxItem: default-inquiry process with "inquiry" item', () => {
    const listingInquiryItem = createListing('listing1', {
      publicData: {
        listingType: 'inquire-bikes',
        transactionProcessAlias: 'default-inquiry',
        unitType: 'inquiry',
      },
    });

    const inquiries = Object.keys(inquiryTransitions).map(trKey => {
      const lineItemsMaybe = trKey !== 'INQUIRE_WITHOUT_PAYMENT' ? lineItems : [];
      return {
        tr: inquiryTransitions[trKey],
        tx: createTransaction({
          id: `id-inquiry-${trKey}-sale`,
          customer,
          provider,
          listing: listingInquiryItem,
          processName: 'default-inquiry',
          lastTransition: inquiryTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(inquiries)('check inquiry: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;
      const stateDataOrder = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataOrder}
          isBooking={false}
          isPurchase={false}
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();
      const quantityFound = screen.queryAllByText('InboxPage.quantity');
      expect(quantityFound).toHaveLength(0);
    });
  });

  describe('InboxItem: default-purchase process with "item"', () => {
    const listingItem = createListing('listing1', {
      publicData: {
        listingType: 'sell-bikes',
        transactionProcessAlias: 'default-purchase',
        unitType: 'item',
      },
    });

    const purchases = Object.keys(purchaseTransitions).map(trKey => {
      const lineItemsMaybe = trKey !== 'INQUIRE' ? lineItems : [];
      return {
        tr: purchaseTransitions[trKey],
        tx: createTransaction({
          id: `id-purchase-${trKey}-sale`,
          customer,
          provider,
          listing: listingItem,
          processName: 'default-purchase',
          lastTransition: purchaseTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(purchases)('check purchase: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;
      const stateDataOrder = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataOrder}
          isBooking={false}
          isPurchase={true}
          stockType="multipleItems"
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();
      const quantityFound = screen.queryAllByText('InboxPage.quantity');
      const expected = tr !== 'transition/inquire' ? 1 : 0;
      expect(quantityFound).toHaveLength(expected);
    });

    // This is quite small component what comes to rendered HTML
    // For now, we rely on snapshot-testing and checking quantity.
    it('InboxItem with stockType "oneItem" matches snapshot of purchase sale', () => {
      const sale = createTransaction({
        id: 'oneItem-sale',
        lastTransition: bookingTransitions.CONFIRM_PAYMENT,
        customer,
        provider,
        listing,
        booking,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems,
      });

      const stateDataOrder = getStateData({
        transaction: sale,
        transactionRole: TX_TRANSITION_ACTOR_PROVIDER,
      });

      const tree = render(
        <InboxItem
          tx={sale}
          transactionRole={TX_TRANSITION_ACTOR_PROVIDER}
          intl={fakeIntl}
          stateData={stateDataOrder}
          isBooking={false}
          isPurchase={true}
          stockType="oneItem"
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();
      expect(screen.queryByText('InboxPage.quantity')).not.toBeInTheDocument();
    });
  });

  describe('InboxItem: default-booking process with "day"', () => {
    const listingDay = createListing('listing-day', {
      publicData: {
        listingType: 'rent-bikes',
        transactionProcessAlias: 'default-booking',
        unitType: 'day',
      },
    });
    const lineItemUnitTypeDay = {
      code: LINE_ITEM_DAY,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1), // 1 day
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(1000, 'USD'),
      reversal: false,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const lineItemsMaybe =
        trKey !== 'INQUIRE' ? [lineItemUnitTypeDay, lineItemProviderCommission] : [];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-sale`,
          customer,
          provider,
          listing: listingDay,
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14)),
            end: new Date(Date.UTC(2022, 5, 15)),
          }),
          processName: 'default-booking',
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(bookings)('check booking: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;
      const stateDataBooking = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataBooking}
          isBooking={true}
          isPurchase={false}
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();

      const quantityFound = screen.queryAllByText('Jun 14, 2022');
      const expected = tr !== 'transition/inquire' ? 1 : 0;
      expect(quantityFound).toHaveLength(expected);
    });
  });

  describe('InboxItem: default-booking process with "night"', () => {
    const listingNight = createListing('listing-night', {
      publicData: {
        listingType: 'rent-bikes',
        transactionProcessAlias: 'default-booking',
        unitType: 'night',
      },
    });

    const lineItemUnitTypeNight = {
      code: LINE_ITEM_NIGHT,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(2), // 2 nights
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(2000, 'USD'),
      reversal: false,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const lineItemsMaybe =
        trKey !== 'INQUIRE' ? [lineItemUnitTypeNight, lineItemProviderCommission] : [];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-order`,
          customer,
          provider,
          listing: listingNight,
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2021, 5, 14)),
            end: new Date(Date.UTC(2021, 5, 16)),
          }),
          processName: 'default-booking',
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(bookings)('check booking: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const stateDataBooking = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataBooking}
          isBooking={true}
          isPurchase={false}
        />
      );

      const quantityFound = screen.queryAllByText('Jun 14 – 16');
      const expected = tr !== 'transition/inquire' ? 1 : 0;
      expect(quantityFound).toHaveLength(expected);
    });
  });

  describe('InboxItem: default-booking process with "hour"', () => {
    const listingHour = createListing('listing-hour', {
      publicData: {
        listingType: 'rent-bikes',
        transactionProcessAlias: 'default-booking',
        unitType: 'hour',
      },
    });

    const lineItemUnitTypeHour = {
      code: LINE_ITEM_HOUR,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(3), // 3 hours
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(3000, 'USD'),
      reversal: false,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const lineItemsMaybe =
        trKey !== 'INQUIRE' ? [lineItemUnitTypeHour, lineItemProviderCommission] : [];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-order`,
          customer,
          provider,
          listing: listingHour,
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14, 10, 0)),
            end: new Date(Date.UTC(2022, 5, 14, 13, 0)),
          }),
          processName: 'default-booking',
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(bookings)('check booking: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const stateDataBooking = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataBooking}
          isBooking={true}
          isPurchase={false}
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();

      const quantityFound = screen.queryAllByText('Jun 14, 2022, 10:00 AM - 1:00 PM');
      const expected = tr !== 'transition/inquire' ? 1 : 0;
      expect(quantityFound).toHaveLength(expected);
    });
  });

  describe('InboxItem: default-negotiation process with "request"', () => {
    const listingRequest = createListing('listing-request', {
      publicData: {
        listingType: 'request',
        transactionProcessAlias: 'default-negotiation',
        unitType: 'request',
      },
    });

    const negotiationTransitions = getProcess('default-negotiation')?.transitions;

    const negotiations = Object.keys(negotiationTransitions).map(trKey => {
      const lineItemsMaybe = trKey !== 'INQUIRE' ? lineItems : [];
      return {
        tr: negotiationTransitions[trKey],
        tx: createTransaction({
          id: `id-negotiation-${trKey}-request`,
          customer,
          provider,
          listing: listingRequest,
          processName: 'default-negotiation',
          processVersion: 1,
          lastTransition: negotiationTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
      };
    });

    test.each(negotiations)('check negotiation: $tr', ({ tr, tx }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const stateDataNegotiation = getStateData({
        transaction: tx,
        transactionRole,
      });

      const tree = render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={stateDataNegotiation}
          isBooking={false}
          isPurchase={false}
        />
      );
      expect(tree.asFragment().firstChild).toMatchSnapshot();

      const quantityNotFound = screen.queryAllByText('InboxPage.quantity');
      const expected = 0;
      expect(quantityNotFound).toHaveLength(expected);
    });
  });
  // HeroDrop: the row of one order (herodrop-kit/STEPS.md step 11)
  describe('HeroDrop: the inbox row', () => {
    const fan = {
      ...createUser('fan'),
      attributes: {
        banned: false,
        deleted: false,
        profile: { displayName: 'vaultkid', abbreviatedName: 'VK' },
      },
    };
    const purchaseTx = listingForTx =>
      createTransaction({
        id: 'id-herodrop-row',
        customer: fan,
        provider,
        listing: listingForTx,
        processName: 'default-purchase',
        processVersion: 1,
        lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems,
      });
    const renderRow = (tx, transactionRole) =>
      render(
        <InboxItem
          tx={tx}
          transactionRole={transactionRole}
          intl={fakeIntl}
          stateData={getStateData({ transaction: tx, transactionRole })}
          isBooking={false}
          isPurchase={true}
          stockType="oneItem"
        />
      );

    it('shows the listing photo, the title, the other person and the date in one link', () => {
      const withPhoto = createListing(
        'listing-photo',
        { publicData: { listingType: 'sell-bikes', transactionProcessAlias: 'default-purchase' } },
        { images: [createImage('photo1')] }
      );
      const { container } = renderRow(purchaseTx(withPhoto), TX_TRANSITION_ACTOR_PROVIDER);

      // The whole row is one link to the sale: the template's avatar link is not shown.
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute('href', '/sale/id-herodrop-row');

      // The small picture is decoration: the title is written next to it.
      const photo = container.querySelector('.itemThumb img');
      expect(photo).toBeInTheDocument();
      expect(photo).toHaveAttribute('alt', '');

      expect(within(links[0]).getByText('listing-photo title')).toBeInTheDocument();
      // A one-word name reads as a handle, the same as on the listing cards.
      expect(within(links[0]).getByText('@vaultkid')).toBeInTheDocument();
      expect(container.querySelector('time.itemDate')).toHaveAttribute(
        'datetime',
        '2022-01-15T00:00:00.000Z'
      );
    });

    it('keeps a pastel square when the listing has no photo', () => {
      const { container } = renderRow(purchaseTx(listing), TX_TRANSITION_ACTOR_PROVIDER);
      const thumb = container.querySelector('.itemThumb');
      expect(thumb).toBeInTheDocument();
      expect(thumb.querySelector('img')).not.toBeInTheDocument();
      expect(thumb.className).toMatch(/thumbTint[0-3]/);
    });

    it('shows the red dot only when the template says there is something new', () => {
      // A paid order waits for the seller to ship it: the seller gets the dot.
      const sale = renderRow(purchaseTx(listing), TX_TRANSITION_ACTOR_PROVIDER);
      expect(sale.container.querySelector('.notificationDot')).toBeInTheDocument();
      sale.unmount();

      // The buyer has nothing to do yet: no dot.
      const order = renderRow(purchaseTx(listing), TX_TRANSITION_ACTOR_CUSTOMER);
      expect(order.container.querySelector('.notificationDot')).not.toBeInTheDocument();
      expect(screen.getByRole('link')).toHaveAttribute('href', '/order/id-herodrop-row');
    });

    // User friction 46
    it('gives a row with a new message the red dot, and says so to screen readers', () => {
      const tx = purchaseTx(listing);
      const { container } = render(
        <InboxItem
          tx={tx}
          transactionRole={TX_TRANSITION_ACTOR_CUSTOMER}
          intl={fakeIntl}
          stateData={getStateData({
            transaction: tx,
            transactionRole: TX_TRANSITION_ACTOR_CUSTOMER,
          })}
          isBooking={false}
          isPurchase={true}
          stockType="oneItem"
          hasNewMessage
        />
      );
      expect(container.querySelector('.notificationDot')).toBeInTheDocument();
      const label = container.querySelector('.srOnly');
      expect(label).toHaveTextContent('HeroDrop.inbox.newMessage');
      expect(screen.getByRole('link')).toContainElement(label);
    });

    it("uses the template's wording for a banned user", () => {
      const bannedFan = {
        ...createUser('fan-banned'),
        attributes: { banned: true, deleted: false },
      };
      const tx = createTransaction({
        id: 'id-herodrop-banned',
        customer: bannedFan,
        provider,
        listing,
        processName: 'default-purchase',
        processVersion: 1,
        lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems,
      });
      renderRow(tx, TX_TRANSITION_ACTOR_PROVIDER);
      expect(screen.getByText('UserDisplayName.banned')).toBeInTheDocument();
    });
  });

  // CapeSwap offers (Build 6, OFFERS): the Offers tab
  describe('CapeSwap offers: the Offers tab', () => {
    const me = createCurrentUser('customer');
    const offerNote = {
      amounts: [{ by: 'customer', inCents: 800, at: '2023-01-15T00:00:00.000Z' }],
    };
    const offer = createTransaction({
      id: 'offer1',
      lastTransition: 'transition/make-offer-1',
      customer,
      provider,
      listing,
      // An hour ago: the offer's 24 hours are not up, so its buttons show
      lastTransitionedAt: new Date(Date.now() - 60 * 60 * 1000),
      lineItems,
    });
    offer.attributes.metadata = { capeswapOffer: offerNote };
    const order = createTransaction({
      id: 'order1',
      lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
      customer,
      provider,
      listing,
      lastTransitionedAt: new Date(Date.UTC(2023, 0, 15)),
      lineItems,
    });
    const stateOf = (offersOn, changes = {}) => ({
      capeswapBuying: { switches: { offers: offersOn } },
      InboxPage: {
        fetchInProgress: false,
        fetchOrdersOrSalesError: null,
        pagination: { page: 1, perPage: 10, totalItems: 2, totalPages: 1 },
        transactionRefs: [{ id: offer.id, type: offer.type }, { id: order.id, type: order.type }],
      },
      marketplaceData: {
        entities: {
          transaction: { offer1: offer, order1: order },
          user: { customer, provider },
          listing: { listing1: listing },
        },
      },
      user: {
        currentUser: me,
        currentUserHasListings: false,
        sendVerificationEmailInProgress: false,
        ...changes,
      },
    });
    const propsFor = tab => ({
      params: { tab },
      scrollingDisabled: false,
      onManageDisableScrolling: noop,
      sendVerificationEmailInProgress: false,
      onResendVerificationEmail: noop,
    });

    it('has no Offers tab while the switch is off', async () => {
      render(<InboxPage {...propsFor('orders')} />, { initialState: stateOf(false) });
      await waitFor(() => {
        expect(screen.getByRole('link', { name: 'HeroDrop.inbox.ordersTab' })).toBeInTheDocument();
      });
      expect(screen.queryByRole('link', { name: /HeroDrop\.offers\.inbox\.tab/ })).toBeNull();
    });

    it('has an Offers tab with the number of offers that wait, while the switch is on', async () => {
      render(<InboxPage {...propsFor('orders')} />, {
        initialState: stateOf(true, { currentUserOfferNotificationCount: 2 }),
      });
      const tab = await screen.findByRole('link', { name: /HeroDrop\.offers\.inbox\.tab/ });
      expect(tab.getAttribute('href')).toContain('/inbox/offers');
      expect(within(tab).getByText('2')).toBeInTheDocument();
    });

    it('keeps an unpaid offer off Purchases, where only real orders are rows', async () => {
      render(<InboxPage {...propsFor('orders')} />, { initialState: stateOf(true) });
      await waitFor(() => {
        const rows = screen.queryAllByRole('link', { name: /listing1/i });
        expect(rows).toHaveLength(1);
        expect(rows[0].getAttribute('href')).toContain('/order/order1');
      });
    });

    it('shows the offer on the Offers tab, with what the buyer can do', async () => {
      render(<InboxPage {...propsFor('offers')} />, { initialState: stateOf(true) });
      expect(await screen.findByText('HeroDrop.offers.status.sellerTurnBuyer')).toBeInTheDocument();
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'HeroDrop.offers.action.withdraw' })
        ).toBeInTheDocument();
      });
      // The paid order is not an offer: one row only
      expect(
        screen.getAllByRole('listitem').filter(li => li.textContent.includes('listing1'))
      ).toHaveLength(1);
      // Offers have no sort box and no chat
      expect(screen.queryByRole('textbox')).toBeNull();
    });
  });

  // CapeSwap pre-launch fix 1: a checkout that was started and never paid ("Payment expired")
  // is not a purchase. It is off Purchases, and under a small link for 24 hours.
  describe('CapeSwap unfinished checkouts', () => {
    const { userEvent } = testingLibrary;
    const me = createCurrentUser('customer');
    const hoursAgo = hours => new Date(Date.now() - hours * 60 * 60 * 1000);
    const txOf = (id, lastTransition, lastTransitionedAt) =>
      createTransaction({
        id,
        lastTransition,
        customer,
        provider,
        listing,
        lastTransitionedAt,
        lineItems,
      });
    const paid = txOf('paid1', purchaseTransitions.CONFIRM_PAYMENT, hoursAgo(30));
    const fresh = txOf('expired-fresh', purchaseTransitions.EXPIRE_PAYMENT, hoursAgo(2));
    const old = txOf('expired-old', purchaseTransitions.EXPIRE_PAYMENT, hoursAgo(25));
    const klarna = txOf('klarna-fresh', purchaseTransitions.EXPIRE_KLARNA_PAYMENT, hoursAgo(3));
    const all = [paid, fresh, old, klarna];
    const stateOf = (unfinishedCount, txs = all) => ({
      InboxPage: {
        fetchInProgress: false,
        fetchOrdersOrSalesError: null,
        pagination: { page: 1, perPage: 10, totalItems: txs.length, totalPages: 1 },
        transactionRefs: txs.map(tx => ({ id: tx.id, type: tx.type })),
        unfinishedCount,
      },
      marketplaceData: {
        entities: {
          transaction: Object.fromEntries(txs.map(tx => [tx.id.uuid, tx])),
          user: { customer, provider },
          listing: { listing1: listing },
        },
      },
      user: {
        currentUser: me,
        currentUserHasListings: false,
        sendVerificationEmailInProgress: false,
      },
    });
    const propsFor = tab => ({
      params: { tab },
      scrollingDisabled: false,
      onManageDisableScrolling: noop,
      sendVerificationEmailInProgress: false,
      onResendVerificationEmail: noop,
    });
    const rowLinks = () =>
      screen.queryAllByRole('link', { name: /listing1/i }).map(a => a.getAttribute('href'));

    it('keeps a payment that expired off Purchases, and links to it in small print', async () => {
      render(<InboxPage {...propsFor('orders')} />, { initialState: stateOf(2) });
      await waitFor(() => {
        expect(rowLinks()).toEqual(['/order/paid1']);
      });
      expect(screen.queryByText(/payment-expired\.status/)).toBeNull();
      const link = screen.getByRole('link', { name: 'HeroDrop.inbox.unfinished.link' });
      expect(link.getAttribute('href')).toBe('/inbox/orders?view=unfinished');
    });

    it('has no link when there is no unfinished checkout from the last 24 hours', async () => {
      render(<InboxPage {...propsFor('orders')} />, { initialState: stateOf(0, [paid, old]) });
      await waitFor(() => {
        expect(rowLinks()).toEqual(['/order/paid1']);
      });
      expect(screen.queryByRole('link', { name: 'HeroDrop.inbox.unfinished.link' })).toBeNull();
    });

    it('lists them behind the link for 24 hours, with a way back and no sort box', async () => {
      const user = userEvent.setup();
      render(<InboxPage {...propsFor('orders')} />, { initialState: stateOf(2) });
      await user.click(await screen.findByRole('link', { name: 'HeroDrop.inbox.unfinished.link' }));
      await waitFor(() => {
        expect(
          screen.getByRole('heading', { name: 'HeroDrop.inbox.unfinished.title' })
        ).toBeInTheDocument();
      });
      // The two from the last 24 hours. Not the paid order, not the one from 25 hours ago.
      expect(rowLinks().sort()).toEqual(['/order/expired-fresh', '/order/klarna-fresh']);
      expect(screen.getByText('HeroDrop.inbox.unfinished.note')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'HeroDrop.inbox.unfinished.link' })).toBeNull();
      expect(
        screen.getByRole('link', { name: 'HeroDrop.inbox.unfinished.back' }).getAttribute('href')
      ).toBe('/inbox/orders');
    });

    // Fix round 2, fix 1: a checkout that was never paid is not a sale. The seller has nothing
    // to do with it, so it is not a row of Sales at all (no link, no list, no count).
    it("keeps every checkout that was never paid off a seller's Sales list", async () => {
      const waiting = txOf('waiting', purchaseTransitions.REQUEST_PAYMENT, hoursAgo(0.1));
      const klarnaWaiting = txOf(
        'klarna-waiting',
        purchaseTransitions.REQUEST_KLARNA_PAYMENT,
        hoursAgo(0.2)
      );
      const sellerState = stateOf(0, [paid, fresh, old, klarna, waiting, klarnaWaiting]);
      sellerState.user.currentUser = createCurrentUser('provider');
      render(<InboxPage {...propsFor('sales')} />, { initialState: sellerState });
      await waitFor(() => {
        expect(rowLinks()).toEqual(['/sale/paid1']);
      });
      expect(screen.queryByText(/payment-expired\.status/)).toBeNull();
      expect(screen.queryByRole('link', { name: 'HeroDrop.inbox.unfinished.link' })).toBeNull();
    });
  });
});
