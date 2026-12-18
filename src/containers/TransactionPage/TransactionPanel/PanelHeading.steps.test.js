import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeIntl } from '../../../util/testData';
import en from '../../../translations/en.json';

import PanelHeading, { orderStepOf, shipPromiseDaysOf, shipWithinDaysOf } from './PanelHeading';

const { screen, within } = testingLibrary;

// User friction #45: where a shipped order is
describe('order steps on the order page', () => {
  it('knows the step of a shipped purchase, and none for other orders', () => {
    expect(orderStepOf('default-purchase', 'purchased', 'shipping')).toBe(0);
    expect(orderStepOf('default-purchase', 'delivered', 'shipping')).toBe(1);
    expect(orderStepOf('default-purchase', 'received', 'shipping')).toBe(2);
    // Launch basics, Build 5: tracking shows it delivered
    expect(orderStepOf('default-purchase', 'carrier-delivered', 'shipping')).toBe(2);
    expect(orderStepOf('default-purchase', 'reviewed', 'shipping')).toBe(3);
    expect(orderStepOf('default-purchase', 'disputed', 'shipping')).toBeNull();
    expect(orderStepOf('default-purchase', 'canceled', 'shipping')).toBeNull();
    expect(orderStepOf('default-purchase', 'delivered', 'pickup')).toBeNull();
    expect(orderStepOf('default-inquiry', 'inquiry', 'none')).toBeNull();
  });

  const heading = (processState, transactionRole) => (
    <PanelHeading
      processName="default-purchase"
      processState={processState}
      transactionRole={transactionRole}
      deliveryMethod="shipping"
      intl={fakeIntl}
      customerName="buyer"
      providerName="seller"
      listingId="l1"
      listingTitle="An item"
    />
  );

  it('shows the steps with the current one marked', () => {
    render(heading('delivered', 'customer'));
    const steps = screen.getByRole('list', { name: 'HeroDrop.order.steps.label' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(4);
    expect(
      within(steps)
        .getByText('HeroDrop.order.steps.shipped')
        .closest('li')
    ).toHaveAttribute('aria-current', 'step');
  });

  it('tells the seller they shipped the order, not delivered it', () => {
    render(heading('delivered', 'provider'));
    expect(screen.getByText('HeroDrop.order.provider.shipped.title')).toBeInTheDocument();
  });

  // User friction #33
  it('shows the order number of a paid order, not of an unpaid one', () => {
    const withId = processState => (
      <PanelHeading
        processName="default-purchase"
        processState={processState}
        transactionRole="customer"
        deliveryMethod="shipping"
        intl={fakeIntl}
        listingId="l1"
        listingTitle="An item"
        orderId="6b12808a-7db2-4b0f-baf0-66022c0e2fe7"
      />
    );
    const { unmount } = render(withId('purchased'));
    expect(screen.getByText('HeroDrop.order.number')).toBeInTheDocument();
    unmount();
    // Launch basics, Build 5: still paid once tracking shows it delivered
    const carrierDelivered = render(withId('carrier-delivered'));
    expect(screen.getByText('HeroDrop.order.number')).toBeInTheDocument();
    carrierDelivered.unmount();
    render(withId('pending-payment'));
    expect(screen.queryByText('HeroDrop.order.number')).toBeNull();
  });
});

// User friction Q4: "ships within 3 business days of payment" while the order waits to be shipped
describe('ship-within line on the order page', () => {
  const waiting = {
    processName: 'default-purchase',
    processState: 'purchased',
    deliveryMethod: 'shipping',
  };

  it('gives 3 business days while a shipped order waits to be shipped', () => {
    expect(shipWithinDaysOf(waiting)).toBe(3);
    expect(shipWithinDaysOf({ ...waiting, protectedData: {}, metadata: {} })).toBe(3);
  });

  it('says nothing once shipped, for pickups, other processes or unpaid orders', () => {
    expect(shipWithinDaysOf({ ...waiting, processState: 'delivered' })).toBeNull();
    expect(shipWithinDaysOf({ ...waiting, processState: 'pending-payment' })).toBeNull();
    expect(shipWithinDaysOf({ ...waiting, deliveryMethod: 'pickup' })).toBeNull();
    expect(shipWithinDaysOf({ ...waiting, processName: 'default-booking' })).toBeNull();
    expect(shipWithinDaysOf(null)).toBeNull();
  });

  it('leaves it to the note with the date when the buyer asked to ship later or a day was added', () => {
    expect(shipWithinDaysOf({ ...waiting, protectedData: { shipAfter: '2026-12-21' } })).toBeNull();
    expect(
      shipWithinDaysOf({ ...waiting, metadata: { capeswapShipBy: { extraDays: 1 } } })
    ).toBeNull();
  });

  const heading = (transactionRole, shipWithinDays) => (
    <PanelHeading
      processName="default-purchase"
      processState="purchased"
      transactionRole={transactionRole}
      deliveryMethod="shipping"
      intl={fakeIntl}
      customerName="buyer"
      providerName="seller"
      listingId="l1"
      listingTitle="An item"
      showExtraInfo
      shipWithinDays={shipWithinDays}
    />
  );

  it('tells the buyer the seller ships within the days, in place of the plain line', () => {
    render(heading('customer', 3));
    expect(screen.getByText('HeroDrop.order.customer.shipWithin')).toBeInTheDocument();
    expect(
      screen.queryByText('TransactionPage.default-purchase.customer.purchased.extraInfo')
    ).toBeNull();
  });

  it('tells the seller to ship within the days', () => {
    render(heading('provider', 3));
    expect(screen.getByText('HeroDrop.order.provider.shipWithin')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.order.customer.shipWithin')).toBeNull();
  });

  it('keeps the plain line when there are no days to show', () => {
    render(heading('customer', null));
    expect(
      screen.getByText('TransactionPage.default-purchase.customer.purchased.extraInfo')
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.order.customer.shipWithin')).toBeNull();
  });
});

// The seller's own shorter promise from "Set up your shop", shown to the buyer next to the rule
describe("the seller's ship promise on the buyer's order page", () => {
  const seller = shop => ({
    id: { uuid: 'seller-1' },
    type: 'user',
    attributes: {
      profile: { displayName: 'Seller', publicData: shop ? { capeswapShop: shop } : {} },
    },
  });

  it('is the promise when it is shorter than the rule, else nothing', () => {
    expect(shipPromiseDaysOf(seller({ shipDays: 1 }), 3)).toBe(1);
    expect(shipPromiseDaysOf(seller({ shipDays: 2 }), 3)).toBe(2);
    // The same as the rule, no promise, or not a number the shop setup offers
    expect(shipPromiseDaysOf(seller({ shipDays: 3 }), 3)).toBeNull();
    expect(shipPromiseDaysOf(seller(null), 3)).toBeNull();
    expect(shipPromiseDaysOf(seller({ shipDays: 0 }), 3)).toBeNull();
    expect(shipPromiseDaysOf(seller({ shipDays: 5 }), 3)).toBeNull();
    expect(shipPromiseDaysOf(seller({ shipDays: '1' }), 3)).toBeNull();
    expect(shipPromiseDaysOf(null, 3)).toBeNull();
    // No rule line (shipped, ship later, a day added): no promise line either
    expect(shipPromiseDaysOf(seller({ shipDays: 1 }), null)).toBeNull();
  });

  const heading = (transactionRole, shipPromiseDays, options) =>
    render(
      <PanelHeading
        processName="default-purchase"
        processState="purchased"
        transactionRole={transactionRole}
        deliveryMethod="shipping"
        intl={fakeIntl}
        customerName="buyer"
        providerName="Seller"
        listingId="l1"
        listingTitle="An item"
        showExtraInfo
        shipWithinDays={3}
        shipPromiseDays={shipPromiseDays}
      />,
      options
    );

  it('tells the buyer the promise and the rule, in place of the rule line', () => {
    heading('customer', 1);
    expect(screen.getByText('HeroDrop.order.customer.shipPromise')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.order.customer.shipWithin')).toBeNull();
  });

  it('keeps the rule line for a seller with no shorter promise', () => {
    heading('customer', null);
    expect(screen.getByText('HeroDrop.order.customer.shipWithin')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.order.customer.shipPromise')).toBeNull();
  });

  it("leaves the seller's own page as it is", () => {
    heading('provider', 1);
    expect(screen.getByText('HeroDrop.order.provider.shipWithin')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.order.customer.shipPromise')).toBeNull();
  });

  it('says both numbers in plain words', () => {
    const { unmount } = heading('customer', 1, { messages: en });
    expect(
      screen.getByText(
        "Seller promises to ship within 1 business day of payment. CapeSwap's rule is 3 business days. You'll be notified when it ships."
      )
    ).toBeInTheDocument();
    unmount();
    heading('customer', 2, { messages: en });
    expect(
      screen.getByText(
        "Seller promises to ship within 2 business days of payment. CapeSwap's rule is 3 business days. You'll be notified when it ships."
      )
    ).toBeInTheDocument();
  });
});
