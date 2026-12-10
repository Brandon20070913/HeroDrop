import React, { useState } from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import GiftChoice, { EMPTY_GIFT, isGiftMessageBlocked } from './GiftChoice';
import GiftNote from './GiftNote';

const { screen, userEvent, fireEvent } = testingLibrary;

const off = id => ({ capeswapFeatures22: { switches: { [id]: false } } });

const Box = ({ showError = false, onValue = () => {} }) => {
  const [value, setValue] = useState(EMPTY_GIFT);
  return (
    <GiftChoice
      value={value}
      onChange={v => {
        setValue(v);
        onValue(v);
      }}
      showError={showError}
    />
  );
};

describe('Send as a gift (22 features, 10) at checkout', () => {
  it('shows the box, and the message only once it is ticked', async () => {
    const user = userEvent.setup();
    const onValue = jest.fn();
    render(<Box onValue={onValue} />, { messages });

    const box = screen.getByRole('checkbox', { name: 'This is a gift' });
    expect(box).not.toBeChecked();
    expect(
      screen.getByText('We ask the seller to leave prices out of the box.')
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Gift message (optional)')).not.toBeInTheDocument();

    await user.click(box);
    expect(box).toBeChecked();
    const message = screen.getByLabelText('Gift message (optional)');
    expect(screen.getByText('0 of 250 characters')).toBeInTheDocument();

    await user.type(message, 'Happy birthday');
    expect(screen.getByText('14 of 250 characters')).toBeInTheDocument();
    expect(onValue).toHaveBeenLastCalledWith({ isGift: true, message: 'Happy birthday' });

    await user.click(box);
    expect(onValue).toHaveBeenLastCalledWith({ isGift: false, message: 'Happy birthday' });
    expect(screen.queryByLabelText('Gift message (optional)')).not.toBeInTheDocument();
  });

  it('stops at 250 characters, counting an emoji as one', async () => {
    const user = userEvent.setup();
    const onValue = jest.fn();
    render(<Box onValue={onValue} />, { messages });
    await user.click(screen.getByRole('checkbox', { name: 'This is a gift' }));
    fireEvent.change(screen.getByLabelText('Gift message (optional)'), {
      target: { value: `${'a'.repeat(249)}🎁🎁` },
    });
    expect(screen.getByText('250 of 250 characters')).toBeInTheDocument();
    expect(onValue.mock.calls[onValue.mock.calls.length - 1][0].message).toBe(
      `${'a'.repeat(249)}🎁`
    );
  });

  it('says so when the message has a phone number or a payment app in it', async () => {
    const user = userEvent.setup();
    render(<Box showError />, { messages });
    await user.click(screen.getByRole('checkbox', { name: 'This is a gift' }));
    const message = screen.getByLabelText('Gift message (optional)');
    await user.type(message, 'venmo me');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please take out phone numbers, emails, links and payment app names.'
    );
    expect(message).toHaveAttribute('aria-invalid', 'true');

    await user.clear(message);
    await user.type(message, 'Enjoy it');
    expect(message).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByText(/Please take out phone numbers/)).not.toBeInTheDocument();
  });

  it('follows the off-site deal blocker switch', () => {
    expect(isGiftMessageBlocked('call 555 123 4567', true)).toBe(true);
    expect(isGiftMessageBlocked('call 555 123 4567', false)).toBe(false);
    expect(isGiftMessageBlocked('Happy birthday', true)).toBe(false);
    expect(isGiftMessageBlocked('', true)).toBe(false);
  });

  it('shows nothing while the feature is off', () => {
    const { container } = render(<Box />, { messages, initialState: off('giftOrders') });
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Send as a gift (22 features, 10) on the order page', () => {
  const gift = { deliveryMethod: 'shipping', gift: true, giftMessage: 'Happy birthday, Sam.' };

  it('tells the seller, shows the message and links to the packing slip', () => {
    render(<GiftNote protectedData={gift} transactionRole="provider" orderId="order-1" />, {
      messages,
    });
    expect(screen.getByRole('heading', { name: 'GIFT: no prices in the box' })).toBeInTheDocument();
    expect(screen.getByText('Happy birthday, Sam.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Print the packing slip' })).toHaveAttribute(
      'href',
      '/sale/order-1/packing-slip'
    );
  });

  it('tells the seller when there is no message', () => {
    render(
      <GiftNote protectedData={{ gift: true }} transactionRole="provider" orderId="order-1" />,
      { messages }
    );
    expect(screen.getByText('No gift message.')).toBeInTheDocument();
  });

  it('shows the buyer their own gift, without the packing slip', () => {
    render(<GiftNote protectedData={gift} transactionRole="customer" orderId="order-1" />, {
      messages,
    });
    expect(screen.getByRole('heading', { name: 'You sent this as a gift' })).toBeInTheDocument();
    expect(screen.getByText('Happy birthday, Sam.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows nothing on an order that is not a gift, or while the feature is off', () => {
    const plain = render(
      <GiftNote protectedData={{ giftMessage: 'hi' }} transactionRole="provider" orderId="o" />,
      { messages }
    );
    expect(plain.container).toBeEmptyDOMElement();
    plain.unmount();
    const switchedOff = render(
      <GiftNote protectedData={gift} transactionRole="provider" orderId="o" />,
      { messages, initialState: off('giftOrders') }
    );
    expect(switchedOff.container).toBeEmptyDOMElement();
  });
});
