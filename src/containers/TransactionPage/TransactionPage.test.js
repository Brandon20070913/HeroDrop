import React, { act } from 'react';
import '@testing-library/jest-dom';
import Decimal from 'decimal.js';

import { types as sdkTypes } from '../../util/sdkLoader';
import {
  LINE_ITEM_DAY,
  LINE_ITEM_HOUR,
  LINE_ITEM_ITEM,
  LINE_ITEM_PROVIDER_COMMISSION,
} from '../../util/types';
import {
  createUser,
  createCurrentUser,
  createListing,
  fakeIntl,
  createTransaction,
  createBooking,
  createMessage,
} from '../../util/testData';
import {
  getHostedConfiguration,
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';

import {
  TX_TRANSITION_ACTOR_CUSTOMER,
  TX_TRANSITION_ACTOR_PROVIDER,
  getProcess,
} from '../../transactions/transaction';

import { getStateData } from './TransactionPage.stateData';
import { isUnpaidOfferStep } from '../../util/capeswapOffersCore';
import { TransactionPageComponent } from './TransactionPage';

const { Money, UUID } = sdkTypes;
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

// User friction X3: chat only after purchase. On an order that was never paid, the chat box is
// replaced by a short note; on every other order it shows as before.
const UNPAID_TRANSITIONS = [
  'transition/request-payment',
  'transition/request-payment-after-inquiry',
  'transition/expire-payment',
  // Klarna at checkout (CHECKOUT_KLARNA): waiting for Klarna, or ended without a payment
  'transition/request-klarna-payment',
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
];
// User friction X5: an order that ended before it was paid says "Not charged", not "Refund"
const NEVER_PAID_TRANSITIONS = [
  'transition/expire-payment',
  'transition/expire-klarna-payment',
  'transition/cancel-klarna-payment',
];
// Klarna at checkout: the buyer's own order page of an order that waits for Klarna sends them
// on to the "back from Klarna" page. It has its own test further down.
const KLARNA_WAITING = 'transition/request-klarna-payment';
const chatIsOpenAfter = tr => {
  if (!UNPAID_TRANSITIONS.includes(tr)) {
    return true;
  }
  expect(
    screen.queryByPlaceholderText('TransactionPanel.sendMessagePlaceholder')
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' })).toBeNull();
  expect(screen.queryByText('HeroDrop.chat.keepOnSite')).toBeNull();
  const closedNote = NEVER_PAID_TRANSITIONS.includes(tr)
    ? 'HeroDrop.chat.closedNotPaid'
    : 'HeroDrop.chat.closedUntilPaid';
  expect(screen.getByText(closedNote)).toBeInTheDocument();
  return false;
};

describe('TransactionPage', () => {
  const lineItemUnitTypeItem = {
    code: LINE_ITEM_ITEM,
    includeFor: ['customer', 'provider'],
    quantity: new Decimal(1),
    unitPrice: new Money(1000, 'USD'),
    lineTotal: new Money(1000, 'USD'),
    reversal: false,
  };
  const lineItemUnitTypeItemReversal = {
    code: LINE_ITEM_ITEM,
    includeFor: ['customer', 'provider'],
    quantity: new Decimal(1),
    unitPrice: new Money(1000 * -1, 'USD'),
    lineTotal: new Money(1000 * -1, 'USD'),
    reversal: true,
  };
  const lineItemProviderCommission = {
    code: LINE_ITEM_PROVIDER_COMMISSION,
    includeFor: ['provider'],
    unitPrice: new Money(100 * -1, 'USD'),
    lineTotal: new Money(100 * -1, 'USD'),
    reversal: false,
  };
  const lineItemProviderCommissionReversal = {
    code: LINE_ITEM_PROVIDER_COMMISSION,
    includeFor: ['provider'],
    unitPrice: new Money(100, 'USD'),
    lineTotal: new Money(100, 'USD'),
    reversal: true,
  };

  const providerId = 'provider';
  const customerId = 'customer';
  const provider = createUser(providerId);
  const customer = createUser(customerId);

  const panelBaseProps = {
    currentUser: createCurrentUser(providerId),
    transactionRole: TX_TRANSITION_ACTOR_PROVIDER,
    totalMessagePages: 1,
    oldestMessagePageFetched: 1,
    fetchTransactionError: null,
    history: {
      push: noop,
    },
    location: {
      search: null,
    },
    intl: fakeIntl,
    messages: [
      createMessage('msg1', {}, { sender: provider }),
      createMessage('msg2', {}, { sender: customer }),
    ],
    params: {
      id: 'tx-id',
    },
    scrollingDisabled: false,
    sendMessageInProgress: false,
    fetchLineItemsInProgress: false,
    fetchMessagesInProgress: false,
    onManageDisableScrolling: noop,
    onSendMessage: noop,
    onSendReview: noop,
    onShowMoreMessages: noop,
    onTransition: noop,
    onFetchTimeSlots: noop,
    callSetInitialValues: noop,
    onInitializeCardPaymentData: noop,
    onFetchTransactionLineItems: noop,
    nextTransitions: null,
    monthlyTimeSlots: {},
    timeSlotsForDate: {},
    showListingImage: true,
    //transaction,
    //lineItems,
  };

  // PURCHASE SALE
  describe('default-purchase process with "item" (Sale)', () => {
    const processName = 'default-purchase';
    const process = getProcess(processName);

    const purchases = Object.keys(purchaseTransitions).map(trKey => {
      const isReversal = process.isRefunded(purchaseTransitions[trKey]);
      const isReceived = process.isCompleted(purchaseTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeItem,
              lineItemUnitTypeItemReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeItem, lineItemProviderCommission];
      return {
        tr: purchaseTransitions[trKey],
        tx: createTransaction({
          id: `id-purchase-${trKey}-sale`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'sell-bikes',
              transactionProcessAlias: 'default-purchase/release-1',
              unitType: 'item',
            },
          }),
          processName,
          lastTransition: purchaseTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    test.each(purchases)('check purchase: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(providerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };
      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const providerTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(providerTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = tr !== 'transition/inquire' ? 2 : 0;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);
      expect(screen.queryAllByText('HeroDrop.money.breakdown.itemPrice')).toHaveLength(
        expectedLength
      );
      // CapeSwap money: the seller's breakdown has no subtotal unless there was a refund
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      expect(screen.queryAllByText('$10.00')).toHaveLength(
        isReversal ? expectedLength * 2 : expectedLength
      );

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$10.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(
        expectedLength
      );
      expect(screen.queryAllByText('-$1.00')).toHaveLength(expectedLength);

      // Order breakdown: commission refund?
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(
        expectedLengthReversal
      );

      // Order breakdown: total (with multiple translation keys)
      const total = isReversal
        ? 'OrderBreakdown.providerTotalRefunded'
        : isReceived
        ? 'HeroDrop.money.breakdown.youGot'
        : 'HeroDrop.money.breakdown.youGet';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      // CapeSwap money: the seller sees no note about the fee
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      expect(screen.getByText('listing-item title')).toBeInTheDocument();

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.provider.transition-mark-delivered.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
        // HeroDrop: the reminder under the composer
        expect(screen.getByText('HeroDrop.chat.keepOnSite')).toBeInTheDocument();
      }
    });
  });

  // PURCHASE ORDER
  describe('default-purchase process with "item" (Order)', () => {
    const processName = 'default-purchase';
    const process = getProcess(processName);

    // { EXPIRE_PAYMENT: purchaseTransitions.EXPIRE_PAYMENT }
    const everyPurchase = Object.keys(purchaseTransitions).map(trKey => {
      const isReversal = process.isRefunded(purchaseTransitions[trKey]);
      const isReceived = process.isCompleted(purchaseTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeItem,
              lineItemUnitTypeItemReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeItem, lineItemProviderCommission];
      return {
        tr: purchaseTransitions[trKey],
        tx: createTransaction({
          id: `id-purchase-${trKey}-order`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'sell-bikes',
              transactionProcessAlias: 'default-purchase/release-1',
              unitType: 'item',
            },
          }),
          processName,
          lastTransition: purchaseTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    const purchases = everyPurchase.filter(p => p.tr !== KLARNA_WAITING);

    test.each(purchases)('check purchase: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const isInquiry = tr === 'transition/inquire';

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };

      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const providerTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(providerTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = isInquiry ? 0 : 2;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);
      expect(screen.queryAllByText('HeroDrop.money.breakdown.itemPrice')).toHaveLength(
        expectedLength
      );
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      expect(screen.queryAllByText('$10.00')).toHaveLength(
        isReversal ? expectedLength * 3 : expectedLength * 2
      ); // base, subtotal, total

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$10.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission (customer should no see this)
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(0);
      expect(screen.queryAllByText('-$1.00')).toHaveLength(0);

      // Order breakdown: commission refund? (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(0);

      // Order breakdown: total (with multiple translation keys)
      const total = 'HeroDrop.money.breakdown.total';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      // NOTE: OrderPanel is codes-plitted and "test.each" don't work with async setup

      expect(screen.queryAllByText('listing-item title')).toHaveLength(1);

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.customer.transition-mark-received-from-purchased.actionButton
      // TransactionPage.default-purchase.customer.transition-mark-received.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
        // HeroDrop: the reminder under the composer
        expect(screen.getByText('HeroDrop.chat.keepOnSite')).toBeInTheDocument();
      }
    });

    // Klarna at checkout (CHECKOUT_KLARNA)
    describe('an order that waits for its Klarna payment', () => {
      const waiting = everyPurchase.find(p => p.tr === KLARNA_WAITING);
      const propsFor = (role, userId, callSetInitialValues) => ({
        ...panelBaseProps,
        currentUser: createCurrentUser(userId),
        transaction: waiting.tx,
        transactionRole: role,
        params: { id: waiting.tx.id.uuid },
        callSetInitialValues,
      });
      const titleOf = role => `TransactionPage.${processName}.${role}.klarna-pending-payment.title`;

      it('sends the buyer to the "back from Klarna" page, and never to the card checkout', async () => {
        const callSetInitialValues = jest.fn();
        await act(async () => {
          render(
            <TransactionPageComponent
              {...propsFor(TX_TRANSITION_ACTOR_CUSTOMER, customerId, callSetInitialValues)}
            />
          );
        });
        expect(callSetInitialValues).not.toHaveBeenCalled();
        expect(screen.queryByText(titleOf(TX_TRANSITION_ACTOR_CUSTOMER))).not.toBeInTheDocument();
        expect(screen.queryByText('TransactionPage.listingTitleMobile')).not.toBeInTheDocument();
      });

      it('shows the seller the order, saying the payment is not finished, with no chat yet', async () => {
        await act(async () => {
          render(
            <TransactionPageComponent {...propsFor(TX_TRANSITION_ACTOR_PROVIDER, providerId)} />
          );
        });
        expect(screen.getByText(titleOf(TX_TRANSITION_ACTOR_PROVIDER))).toBeInTheDocument();
        expect(
          screen.queryByPlaceholderText('TransactionPanel.sendMessagePlaceholder')
        ).not.toBeInTheDocument();
      });
    });

    // HeroDrop: the soft note for a buyer who has not confirmed their email yet
    // CapeSwap offers (Build 6): an unpaid offer has no order page
    describe('an offer that was not paid (Build 6)', () => {
      const offerTx = (lastTransition, lineItems = [lineItemUnitTypeItem]) =>
        createTransaction({
          id: 'id-offer',
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'sell-bikes',
              transactionProcessAlias: 'default-purchase/release-1',
              unitType: 'item',
              shippingPriceInSubunitsOneItem: 500,
            },
          }),
          processName,
          lastTransition,
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems,
        });
      const propsFor = (tx, role, userId, callSetInitialValues) => ({
        ...panelBaseProps,
        currentUser: createCurrentUser(userId),
        transaction: tx,
        transactionRole: role,
        params: { id: tx.id.uuid },
        callSetInitialValues,
      });
      const titleOf = (tx, role) =>
        `TransactionPage.${processName}.${role}.${process.getState(tx)}.title`;

      it('sends the buyer of an accepted offer on to pay it, without the old price lines', async () => {
        const tx = offerTx('transition/accept-offer-1');
        const callSetInitialValues = jest.fn();
        await act(async () => {
          render(
            <TransactionPageComponent
              {...propsFor(tx, TX_TRANSITION_ACTOR_CUSTOMER, customerId, callSetInitialValues)}
            />
          );
        });
        expect(callSetInitialValues).toHaveBeenCalledTimes(1);
        const values = callSetInitialValues.mock.calls[0][1];
        expect(values.transaction.id.uuid).toBe(tx.id.uuid);
        expect(values.transaction.attributes.lineItems).toEqual([]);
        expect(values.orderData).toEqual({ quantity: 1, deliveryMethod: 'shipping' });
      });

      it('sends everyone else to the Offers tab: no order page for an unpaid offer', async () => {
        const cases = [
          ['transition/make-offer-1', TX_TRANSITION_ACTOR_CUSTOMER, customerId],
          ['transition/make-offer-1', TX_TRANSITION_ACTOR_PROVIDER, providerId],
          ['transition/accept-offer-1', TX_TRANSITION_ACTOR_PROVIDER, providerId],
          ['transition/expire-offer-hold', TX_TRANSITION_ACTOR_CUSTOMER, customerId],
        ];
        for (const [lastTransition, role, userId] of cases) {
          const tx = offerTx(lastTransition);
          const callSetInitialValues = jest.fn();
          let tree;
          await act(async () => {
            tree = render(
              <TransactionPageComponent {...propsFor(tx, role, userId, callSetInitialValues)} />
            );
          });
          expect(callSetInitialValues).not.toHaveBeenCalled();
          expect(screen.queryByText(titleOf(tx, role))).not.toBeInTheDocument();
          expect(screen.queryByText('TransactionPage.listingTitleMobile')).not.toBeInTheDocument();
          tree.unmount();
        }
      });
    });

    const paid = purchases.find(p => p.tr === purchaseTransitions.CONFIRM_PAYMENT);
    const renderOrderFor = async emailVerified => {
      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId, { emailVerified }),
        transaction: paid.tx,
        transactionRole: TX_TRANSITION_ACTOR_CUSTOMER,
        params: { id: paid.tx.id?.uuid },
      };
      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });
    };

    it('shows the "confirm your email" note to a buyer whose email is not confirmed', async () => {
      await renderOrderFor(false);
      expect(screen.getByTestId('verify-email-reminder')).toBeInTheDocument();
      expect(screen.getByText('HeroDrop.verifyEmailReminder.title')).toBeInTheDocument();
    });

    it('shows no such note to a buyer whose email is confirmed', async () => {
      await renderOrderFor(true);
      expect(screen.queryByTestId('verify-email-reminder')).not.toBeInTheDocument();
    });
  });

  // BOOKING SALE
  describe('default-booking process with "day" (Sale)', () => {
    const processName = 'default-booking';
    const process = getProcess(processName);
    const lineItemUnitTypeDay = {
      code: LINE_ITEM_DAY,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1), // 1 day
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(1000, 'USD'),
      reversal: false,
    };
    const lineItemUnitTypeDayReversal = {
      code: LINE_ITEM_DAY,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1), // 1 day
      unitPrice: new Money(1000 * -1, 'USD'),
      lineTotal: new Money(1000 * -1, 'USD'),
      reversal: true,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const isReversal = process.isRefunded(bookingTransitions[trKey]);
      const isReceived = process.isCompleted(bookingTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeDay,
              lineItemUnitTypeDayReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeDay, lineItemProviderCommission];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-sale`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'rent-bikes',
              transactionProcessAlias: 'default-booking/release-1',
              unitType: 'day',
            },
          }),
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14)),
            end: new Date(Date.UTC(2022, 5, 15)),
          }),
          processName,
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    test.each(bookings)('check booking: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;
      const isInquiry = tr === 'transition/inquire';

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(providerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };

      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(txTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = isInquiry ? 0 : 2;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.bookingStart')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tuesday')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('OrderBreakdown.bookingEnd')).toHaveLength(expectedLength);
      //expect(screen.queryAllByText('Tuesday')).toHaveLength(expectedLength);
      //expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.baseUnitDay')).toHaveLength(expectedLength);
      // CapeSwap money: the seller's breakdown has no subtotal unless there was a refund
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      expect(screen.queryAllByText('$10.00')).toHaveLength(
        isReversal ? expectedLength * 2 : expectedLength
      );

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$10.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(
        expectedLength
      );
      expect(screen.queryAllByText('-$1.00')).toHaveLength(expectedLength);

      // Order breakdown: commission refund?
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(
        expectedLengthReversal
      );

      // Order breakdown: total (with multiple translation keys)
      const total = isReversal
        ? 'OrderBreakdown.providerTotalRefunded'
        : isReceived
        ? 'HeroDrop.money.breakdown.youGot'
        : 'HeroDrop.money.breakdown.youGet';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);
      expect(screen.queryAllByText('$9.00')).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      // CapeSwap money: the seller sees no note about the fee
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      expect(screen.getByText('listing-item title')).toBeInTheDocument();

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.provider.transition-mark-delivered.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
      }
    });
  });

  // BOOKING ORDER
  describe('default-booking process with "day" (Order)', () => {
    const processName = 'default-booking';
    const process = getProcess(processName);
    const lineItemUnitTypeDay = {
      code: LINE_ITEM_DAY,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1), // 1 day
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(1000, 'USD'),
      reversal: false,
    };
    const lineItemUnitTypeDayReversal = {
      code: LINE_ITEM_DAY,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(1), // 1 day
      unitPrice: new Money(1000 * -1, 'USD'),
      lineTotal: new Money(1000 * -1, 'USD'),
      reversal: true,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const isReversal = process.isRefunded(bookingTransitions[trKey]);
      const isReceived = process.isCompleted(bookingTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeDay,
              lineItemUnitTypeDayReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeDay, lineItemProviderCommission];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-order`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'rent-bikes',
              transactionProcessAlias: 'default-booking/release-1',
              unitType: 'day',
            },
          }),
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14)),
            end: new Date(Date.UTC(2022, 5, 15)),
          }),
          processName,
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    test.each(bookings)('check booking: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const isInquiry = tr === 'transition/inquire';

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };

      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(txTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = isInquiry ? 0 : 2;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.bookingStart')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tuesday')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('OrderBreakdown.bookingEnd')).toHaveLength(expectedLength);
      //expect(screen.queryAllByText('Tuesday')).toHaveLength(expectedLength);
      //expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.baseUnitDay')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      expect(screen.queryAllByText('$10.00')).toHaveLength(
        isReversal ? expectedLength * 3 : expectedLength * 2
      ); // base, subtotal, total

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$10.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission (customer should no see this)
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(0);
      expect(screen.queryAllByText('-$1.00')).toHaveLength(0);

      // Order breakdown: commission refund? (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(0);

      // Order breakdown: total (with multiple translation keys)
      const total = 'HeroDrop.money.breakdown.total';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      // NOTE: OrderPanel is codes-plitted and "test.each" don't work with async setup
      expect(screen.queryAllByText('listing-item title')).toHaveLength(1);

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.provider.transition-mark-delivered.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
      }
    });
  });

  // BOOKING SALE (hour)
  describe('default-booking process with "hour" (Sale)', () => {
    const processName = 'default-booking';
    const process = getProcess(processName);
    const lineItemUnitTypeHour = {
      code: LINE_ITEM_HOUR,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(3), // 3 hours
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(3000, 'USD'),
      reversal: false,
    };
    const lineItemUnitTypeHourReversal = {
      code: LINE_ITEM_HOUR,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(3), // 3 hours
      unitPrice: new Money(1000 * -1, 'USD'),
      lineTotal: new Money(3000 * -1, 'USD'),
      reversal: true,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const isReversal = process.isRefunded(bookingTransitions[trKey]);
      const isReceived = process.isCompleted(bookingTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeHour,
              lineItemUnitTypeHourReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeHour, lineItemProviderCommission];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-sale`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'rent-bikes',
              transactionProcessAlias: 'default-booking/release-1',
              unitType: 'hour',
            },
          }),
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14, 10, 0, 0)),
            end: new Date(Date.UTC(2022, 5, 14, 13, 0, 0)),
          }),
          processName,
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    test.each(bookings)('check booking: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_PROVIDER;
      const isInquiry = tr === 'transition/inquire';

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(providerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };

      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(txTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = isInquiry ? 0 : 2;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.bookingStart')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tue 10:00 AM')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tue 1:00 PM')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('OrderBreakdown.bookingEnd')).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.baseUnitHour')).toHaveLength(expectedLength);
      // CapeSwap money: the seller's breakdown has no subtotal unless there was a refund
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      expect(screen.queryAllByText('$30.00')).toHaveLength(
        isReversal ? expectedLength * 2 : expectedLength
      );

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$30.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(
        expectedLength
      );
      expect(screen.queryAllByText('-$1.00')).toHaveLength(expectedLength);

      // Order breakdown: commission refund?
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(
        expectedLengthReversal
      );

      // Order breakdown: total (with multiple translation keys)
      const total = isReversal
        ? 'OrderBreakdown.providerTotalRefunded'
        : isReceived
        ? 'HeroDrop.money.breakdown.youGot'
        : 'HeroDrop.money.breakdown.youGet';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);
      expect(screen.queryAllByText('$9.00')).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      // CapeSwap money: the seller sees no note about the fee
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      expect(screen.getByText('listing-item title')).toBeInTheDocument();

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.provider.transition-mark-delivered.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
      }
    });
  });

  // BOOKING SALE (hour)
  describe('default-booking process with "hour" (Order)', () => {
    const processName = 'default-booking';
    const process = getProcess(processName);
    const lineItemUnitTypeHour = {
      code: LINE_ITEM_HOUR,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(3), // 3 hours
      unitPrice: new Money(1000, 'USD'),
      lineTotal: new Money(3000, 'USD'),
      reversal: false,
    };
    const lineItemUnitTypeHourReversal = {
      code: LINE_ITEM_HOUR,
      includeFor: ['customer', 'provider'],
      quantity: new Decimal(3), // 3 hours
      unitPrice: new Money(1000 * -1, 'USD'),
      lineTotal: new Money(3000 * -1, 'USD'),
      reversal: true,
    };

    const bookings = Object.keys(bookingTransitions).map(trKey => {
      const isReversal = process.isRefunded(bookingTransitions[trKey]);
      const isReceived = process.isCompleted(bookingTransitions[trKey]);
      const lineItemsMaybe =
        trKey == 'INQUIRE'
          ? []
          : isReversal
          ? [
              lineItemUnitTypeHour,
              lineItemUnitTypeHourReversal,
              lineItemProviderCommission,
              lineItemProviderCommissionReversal,
            ]
          : [lineItemUnitTypeHour, lineItemProviderCommission];
      return {
        tr: bookingTransitions[trKey],
        tx: createTransaction({
          id: `id-booking-${trKey}-order`,
          customer,
          provider,
          listing: createListing('listing-item', {
            publicData: {
              listingType: 'rent-bikes',
              transactionProcessAlias: 'default-booking/release-1',
              unitType: 'hour',
            },
          }),
          booking: createBooking('booking-id', {
            start: new Date(Date.UTC(2022, 5, 14, 10, 0, 0)),
            end: new Date(Date.UTC(2022, 5, 14, 13, 0, 0)),
          }),
          processName,
          lastTransition: bookingTransitions[trKey],
          lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
          lineItems: lineItemsMaybe,
        }),
        isReversal,
        isReceived,
      };
    });

    test.each(bookings)('check purchase: $tr', async ({ tr, tx, isReversal, isReceived }) => {
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const isInquiry = tr === 'transition/inquire';

      const stateData = getStateData(
        {
          transaction: tx,
          transactionRole,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        process
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: tx,
        transactionRole,
        params: {
          id: tx.id?.uuid,
        },
      };

      await act(async () => {
        render(<TransactionPageComponent {...props} />);
      });

      const state = stateData.processState;
      const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
      expect(screen.getByText(txTitle)).toBeInTheDocument();

      expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

      // Order breakdown
      const expectedLength = isInquiry ? 0 : 2;
      expect(
        screen.queryAllByText(`TransactionPanel.${processName}.orderBreakdownTitle`)
      ).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.bookingStart')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tue 10:00 AM')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Tue 1:00 PM')).toHaveLength(expectedLength);
      expect(screen.queryAllByText('Jun 14')).toHaveLength(expectedLength * 2);
      expect(screen.queryAllByText('OrderBreakdown.bookingEnd')).toHaveLength(expectedLength);

      expect(screen.queryAllByText('OrderBreakdown.baseUnitHour')).toHaveLength(expectedLength);
      // // CapeSwap money: the seller's breakdown has no subtotal unless there was a refund
      expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
        isReversal ? expectedLength : 0
      );
      // expect(screen.queryAllByText('OrderBreakdown.subTotal')).toHaveLength(
      //   isReversal ? expectedLength : 0
      // );
      // expect(screen.queryAllByText('$30.00')).toHaveLength(
      //   isReversal ? expectedLength * 3 : expectedLength * 2
      // ); // base, subtotal, total

      // Order breakdown: refund?
      const expectedLengthReversal = isReversal ? 2 : 0;
      // User friction X5: a payment that lapsed before it was paid says "Not charged"
      const refundLabel = NEVER_PAID_TRANSITIONS.includes(tr)
        ? 'HeroDrop.money.breakdown.notCharged'
        : 'OrderBreakdown.refund';
      expect(screen.queryAllByText(refundLabel)).toHaveLength(expectedLengthReversal);
      expect(screen.queryAllByText('-$30.00')).toHaveLength(expectedLengthReversal);

      // Order breakdown: commission (customer should no see this)
      expect(screen.queryAllByText('HeroDrop.money.breakdown.sellerFee')).toHaveLength(0);
      expect(screen.queryAllByText('-$1.00')).toHaveLength(0);

      // Order breakdown: commission refund? (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.refundProviderFee')).toHaveLength(0);

      // Order breakdown: total (with multiple translation keys)
      const total = 'HeroDrop.money.breakdown.total';
      const expectedTotal = isReversal ? expectedLengthReversal : expectedLength;
      expect(screen.queryAllByText(total)).toHaveLength(expectedTotal);

      // A note about commission (customer should no see this)
      expect(screen.queryAllByText('OrderBreakdown.commissionFeeNote')).toHaveLength(0);

      // Activity feed (here we just check the heading)
      expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

      // Listing's title (side card)
      // NOTE: OrderPanel is codes-plitted and "test.each" don't work with async setup
      expect(screen.queryAllByText('listing-item title')).toHaveLength(1);

      // Primary action button
      // E.g.
      // TransactionPage.default-purchase.provider.transition-mark-delivered.actionButton
      // TransactionPage.leaveReview.actionButton (twice)
      const primaryButtonText = stateData.primaryButtonProps?.buttonText || 'no-button';
      // length == 2 => mobile & desktop are rendered separately
      const expectedLengthPrimary = stateData.primaryButtonProps?.buttonText ? 2 : 0;
      expect(screen.queryAllByText(primaryButtonText)).toHaveLength(expectedLengthPrimary);

      // Messaging (user friction X3: no chat box on an unpaid or lapsed order)
      if (chatIsOpenAfter(tr)) {
        const sendMsg = screen.getByPlaceholderText('TransactionPanel.sendMessagePlaceholder');
        expect(sendMsg).toBeInTheDocument();
        const sendMsgButton = screen.queryByRole('button', { name: 'SendMessageForm.sendMessage' });
        expect(sendMsgButton).toBeInTheDocument();
      }
    });
  });

  // With OrderPanel
  // NOTE: OrderPanel is code-splitted away. Due to async nature, it can't be tested with "test.each()"
  describe('Transaction process with OrderPanel', () => {
    const createInquiry = (processName, unitType, lastTransition) =>
      createTransaction({
        id: `id-${processName}-inquiry-order`,
        customer,
        provider,
        listing: createListing('listing-item', {
          publicData: {
            listingType: `${processName}-bikes`,
            transactionProcessAlias: `${processName}/release-1`,
            unitType,
          },
        }),
        processName,
        lastTransition,
        lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
        lineItems: [],
      });

    it('Inquiry with OrderPanel - hour unit', async () => {
      const config = getHostedConfiguration();
      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-booking';
      const bookingInquiry = createInquiry(processName, 'hour', bookingTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: bookingInquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: bookingInquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: bookingInquiry.id?.uuid,
        },
        lineItems: [],
        monthlyTimeSlots: {
          ['2022-06']: {
            fetchTimeSlotsError: null,
            fetchTimeSlotsInProgress: false,
            timeSlots: [],
          },
        },
      };

      const { getByText, getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Listing's title (side card)
        expect(getAllByText('listing-item title')).toHaveLength(3);
        // Default unit price is $55
        expect(getAllByText('OrderPanel.price')).toHaveLength(1);
        expect(getAllByText('OrderPanel.priceInMobileCTA')).toHaveLength(1);
        expect(getAllByText('OrderPanel.perUnit')).toHaveLength(1);

        // BookingTimeForm inputs
        expect(getByText('BookingTimeForm.bookingStartTitle')).toBeInTheDocument();
        expect(getByText('FieldDateAndTimeInput.startTime')).toBeInTheDocument();
        expect(getByText('FieldDateAndTimeInput.endTime')).toBeInTheDocument();
        expect(getByText('BookingTimeForm.requestToBook')).toBeInTheDocument();
      });
    });

    it('Inquiry with restricted view rights should not show OrderPanel - hour unit', async () => {
      const config = {
        ...getHostedConfiguration(),
        accessControl: { marketplace: { private: true } },
      };

      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-booking';
      const bookingInquiry = createInquiry(processName, 'hour', bookingTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: bookingInquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const currentUser = createCurrentUser(customerId);
      currentUser.effectivePermissionSet.attributes.read = 'permissions/deny';

      const props = {
        ...panelBaseProps,
        currentUser,
        transaction: bookingInquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: bookingInquiry.id?.uuid,
        },
        lineItems: [],
      };

      const { getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Show listing's title only (side card)
        expect(getAllByText('listing-item title')).toHaveLength(1);

        // Don't show listing pricing
        expect(screen.queryByText('OrderPanel.price')).toBeNull();
        expect(screen.queryByText('OrderPanel.priceInMobileCTA')).toBeNull();
        expect(screen.queryByText('OrderPanel.perUnit')).toBeNull();

        // Don't show BookingTimeForm inputs
        expect(screen.queryByText('BookingTimeForm.bookingStartTitle')).toBeNull();
        expect(screen.queryByText('FieldDateAndTimeInput.startTime')).toBeNull();
        expect(screen.queryByText('FieldDateAndTimeInput.endTime')).toBeNull();
        expect(screen.queryByText('BookingTimeForm.requestToBook')).toBeNull();
      });
    });

    it('Inquiry with OrderPanel - day unit', async () => {
      const config = getHostedConfiguration();
      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-booking';
      const bookingInquiry = createInquiry(processName, 'day', bookingTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: bookingInquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: bookingInquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: bookingInquiry.id?.uuid,
        },
        lineItems: [],
        monthlyTimeSlots: {
          ['2022-06']: {
            fetchTimeSlotsError: null,
            fetchTimeSlotsInProgress: false,
            timeSlots: [],
          },
        },
      };

      const { getByText, getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Listing's title (side card)
        expect(getAllByText('listing-item title')).toHaveLength(3);
        // Default unit price is $55
        expect(getAllByText('OrderPanel.price')).toHaveLength(1);
        expect(getAllByText('OrderPanel.priceInMobileCTA')).toHaveLength(1);
        expect(getAllByText('OrderPanel.perUnit')).toHaveLength(1);

        // BookingTimeForm inputs
        expect(getByText('BookingDatesForm.bookingStartTitle')).toBeInTheDocument();
        expect(getByText('BookingDatesForm.bookingEndTitle')).toBeInTheDocument();
        expect(getByText('BookingDatesForm.requestToBook')).toBeInTheDocument();
      });
    });

    it('Inquiry with restricted view rights should not show OrderPanel - day unit', async () => {
      const config = {
        ...getHostedConfiguration(),
        accessControl: { marketplace: { private: true } },
      };

      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-booking';
      const bookingInquiry = createInquiry(processName, 'day', bookingTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: bookingInquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const currentUser = createCurrentUser(customerId);
      currentUser.effectivePermissionSet.attributes.read = 'permissions/deny';

      const props = {
        ...panelBaseProps,
        currentUser,
        transaction: bookingInquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: bookingInquiry.id?.uuid,
        },
        lineItems: [],
      };

      const { getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Show listing's title only (side card)
        expect(getAllByText('listing-item title')).toHaveLength(1);

        // Don't show listing pricing
        expect(screen.queryByText('OrderPanel.price')).toBeNull();
        expect(screen.queryByText('OrderPanel.priceInMobileCTA')).toBeNull();
        expect(screen.queryByText('OrderPanel.perUnit')).toBeNull();

        // Don't show BookingDatesForm inputs
        expect(screen.queryByText('BookingDatesForm.bookingStartTitle')).toBeNull();
        expect(screen.queryByText('BookingDatesForm.bookingEndTitle')).toBeNull();
        expect(screen.queryByText('BookingDatesForm.requestToBook')).toBeNull();
      });
    });

    it('Inquiry with OrderPanel - item unit', async () => {
      const config = getHostedConfiguration();
      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-purchase';
      const inquiry = createInquiry(processName, 'item', purchaseTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: inquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const props = {
        ...panelBaseProps,
        currentUser: createCurrentUser(customerId),
        transaction: inquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: inquiry.id?.uuid,
        },
        lineItems: [],
        monthlyTimeSlots: {
          ['2022-06']: {
            fetchTimeSlotsError: null,
            fetchTimeSlotsInProgress: false,
            timeSlots: [],
          },
        },
      };

      const { getByText, getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Listing's title (side card)
        expect(getAllByText('listing-item title')).toHaveLength(3);
        // Default unit price is $55
        expect(getAllByText('OrderPanel.price')).toHaveLength(1);
        expect(getAllByText('OrderPanel.priceInMobileCTA')).toHaveLength(1);
        expect(getAllByText('OrderPanel.perUnit')).toHaveLength(1);

        // Order purchase CTA
        expect(getByText('OrderPanel.ctaButtonMessagePurchase')).toBeInTheDocument();
      });
    });

    it('Inquiry with restricted view rights should not show OrderPanel - item unit', async () => {
      const config = {
        ...getHostedConfiguration(),
        accessControl: { marketplace: { private: true } },
      };

      const routeConfiguration = getRouteConfiguration(config.layout);
      const processName = 'default-purchase';
      const inquiry = createInquiry(processName, 'item', purchaseTransitions.INQUIRE);
      const transactionRole = TX_TRANSITION_ACTOR_CUSTOMER;
      const nextTransitions = [
        {
          id: new UUID('next-transition'),
          type: 'processTransition',
          attributes: {
            name: 'transition/request-payment-after-inquiry',
            actor: [transactionRole],
            actions: [],
            params: {},
          },
        },
      ];

      const stateData = getStateData(
        {
          transaction: inquiry,
          transactionRole,
          nextTransitions,
          intl: fakeIntl,
          transitionInProgress: false,
          transitionError: null,
          onTransition: noop,
          sendReviewInProgress: false,
          sendReviewError: null,
          onOpenReviewModal: noop,
        },
        getProcess(processName)
      );

      const currentUser = createCurrentUser(customerId);
      currentUser.effectivePermissionSet.attributes.read = 'permissions/deny';

      const props = {
        ...panelBaseProps,
        currentUser,
        transaction: inquiry,
        transactionRole,
        nextTransitions,
        params: {
          id: inquiry.id?.uuid,
        },
        lineItems: [],
      };

      const { getAllByText } = render(<TransactionPageComponent {...props} />, {
        config,
        routeConfiguration,
      });

      await waitFor(() => {
        const state = stateData.processState;
        const txTitle = `TransactionPage.${processName}.${transactionRole}.${state}.title`;
        expect(screen.getByText(txTitle)).toBeInTheDocument();

        expect(screen.getByText('TransactionPage.listingTitleMobile')).toBeInTheDocument();

        // Activity feed (here we just check the heading)
        expect(screen.getByText('TransactionPanel.activityHeading')).toBeInTheDocument();

        // Show listing's title only (side card)
        expect(getAllByText('listing-item title')).toHaveLength(1);

        // Don't show listing pricing
        expect(screen.queryByText('OrderPanel.price')).toBeNull();
        expect(screen.queryByText('OrderPanel.priceInMobileCTA')).toBeNull();
        expect(screen.queryByText('OrderPanel.perUnit')).toBeNull();

        // Don't show order purchase CTA
        expect(screen.queryByText('OrderPanel.ctaButtonMessagePurchase')).toBeNull();
      });
    });
  });

  // Trust rebuild 6-2: the seller sees the buyer badges the buyer holds; the buyer doesn't get
  // a card about themselves
  describe('buyer badges on the order', () => {
    withTrustSwitches({ buyerBadges: true });

    const badgedCustomer = createUser(customerId, {
      profile: {
        displayName: 'mintoncard',
        abbreviatedName: 'MC',
        metadata: { buyerBadges: { 'good-citizen': true, eyewitness: false } },
      },
    });
    const tx = createTransaction({
      id: 'id-purchase-buyer-badges',
      customer: badgedCustomer,
      provider,
      listing: createListing('listing-item', {
        publicData: {
          transactionProcessAlias: 'default-purchase/release-1',
          unitType: 'item',
        },
      }),
      processName: 'default-purchase',
      lastTransition: purchaseTransitions.CONFIRM_PAYMENT,
      lastTransitionedAt: new Date(Date.UTC(2022, 0, 15)),
      lineItems: [lineItemUnitTypeItem, lineItemProviderCommission],
    });
    const renderAs = async (transactionRole, userId) => {
      await act(async () => {
        render(
          <TransactionPageComponent
            {...panelBaseProps}
            currentUser={createCurrentUser(userId)}
            transaction={tx}
            transactionRole={transactionRole}
            params={{ id: tx.id.uuid }}
          />
        );
      });
    };

    it('the seller sees them', async () => {
      await renderAs(TX_TRANSITION_ACTOR_PROVIDER, providerId);
      expect(screen.getByText('HeroDrop.buyerBadges.orderTitle')).toBeInTheDocument();
      const list = screen.getByRole('list', { name: 'HeroDrop.buyerBadges.title' });
      expect(within(list).getAllByRole('listitem')).toHaveLength(1);
      expect(list).toHaveTextContent('HeroDrop.buyerBadges.names.original.good-citizen');
    });

    it('the buyer does not', async () => {
      await renderAs(TX_TRANSITION_ACTOR_CUSTOMER, customerId);
      expect(screen.queryByText('HeroDrop.buyerBadges.orderTitle')).toBeNull();
    });
  });
});
