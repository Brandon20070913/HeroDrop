import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import { fakeIntl } from '../../../util/testData';

import PanelHeading, { orderStepOf } from './PanelHeading';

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
