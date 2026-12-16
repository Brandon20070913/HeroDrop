/**
 * Launch basics, Build 5: "Mark as shipped" saves the tracking number first, then marks the
 * order shipped. Nothing is marked shipped when the number doesn't save.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import messages from '../../../translations/en.json';
import ShipModal from './ShipModal';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';

const answer = (status, body) =>
  Promise.resolve({ ok: status === 200, status, json: () => Promise.resolve(body) });

const openModal = (props = {}) => {
  const onMarkShipped = jest.fn(() => Promise.resolve());
  const onCloseModal = jest.fn();
  const onSendTracking = jest.fn(() => Promise.resolve({ payload: { uuid: 'msg-1' } }));
  render(
    <ShipModal
      id="ShipOrderModal"
      isOpen
      transactionId={TX}
      onCloseModal={onCloseModal}
      onManageDisableScrolling={() => {}}
      onMarkShipped={onMarkShipped}
      onSendTracking={onSendTracking}
      {...props}
    />,
    { messages, withPortals: true }
  );
  return { onMarkShipped, onCloseModal, onSendTracking };
};

const fillIn = async (user, carrier, number) => {
  await user.selectOptions(screen.getByLabelText('Carrier'), carrier);
  await user.type(screen.getByLabelText('Tracking number'), number);
};

afterEach(() => {
  delete window.fetch;
});

describe('Mark as shipped (Build 5)', () => {
  it('saves the tracking number, then marks the order shipped and closes', async () => {
    window.fetch = jest.fn(() =>
      answer(200, { ok: true, tracking: { carrier: 'ups', number: '1Z999AA10123456784' } })
    );
    const user = userEvent.setup();
    const { onMarkShipped, onCloseModal, onSendTracking } = openModal();
    expect(screen.getByText(/the buyer has 3 days to report a problem/)).toBeInTheDocument();
    expect(screen.getByText(/send it to the buyer in the order chat too/)).toBeInTheDocument();

    await fillIn(user, 'UPS', '1Z 999 AA1 0123456784');
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));

    await waitFor(() => expect(onCloseModal).toHaveBeenCalled());
    const [url, options] = window.fetch.mock.calls[0];
    expect(url).toMatch(/\/api\/capeswap\/order-tracking$/);
    expect(JSON.parse(options.body)).toEqual({
      transactionId: TX,
      carrier: 'ups',
      number: '1Z 999 AA1 0123456784',
    });
    expect(onMarkShipped).toHaveBeenCalledTimes(1);
    // ...and sends the saved number to the buyer in the chat, as the tracking box did
    expect(onSendTracking).toHaveBeenCalledWith(
      "Here's the UPS tracking number for your order: 1Z999AA10123456784"
    );
  });

  it('closes even when the chat message fails, and words "another carrier" plainly', async () => {
    window.fetch = jest.fn(() =>
      answer(200, { ok: true, tracking: { carrier: 'other', number: 'ABC12345678' } })
    );
    const user = userEvent.setup();
    const onSendTracking = jest.fn(() => Promise.reject(new Error('closed')));
    const { onCloseModal } = openModal({ onSendTracking });
    await fillIn(user, 'Another carrier', 'ABC12345678');
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));
    await waitFor(() => expect(onCloseModal).toHaveBeenCalled());
    expect(onSendTracking).toHaveBeenCalledWith(
      "Here's the tracking number for your order: ABC12345678"
    );
  });

  it("doesn't mention the chat when the chat is closed", () => {
    openModal({ onSendTracking: null });
    expect(screen.queryByText(/order chat too/)).not.toBeInTheDocument();
  });

  it("doesn't mark it shipped when the number doesn't save", async () => {
    window.fetch = jest.fn(() =>
      answer(400, { ok: false, error: 'bad-request', reason: 'number' })
    );
    const user = userEvent.setup();
    const { onMarkShipped, onCloseModal, onSendTracking } = openModal();
    await fillIn(user, 'USPS', 'hello there');
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));

    expect(
      await screen.findByText("That doesn't look like a tracking number. Check it and try again.")
    ).toBeInTheDocument();
    expect(onMarkShipped).not.toHaveBeenCalled();
    expect(onSendTracking).not.toHaveBeenCalled();
    expect(onCloseModal).not.toHaveBeenCalled();
  });

  it('says so when the order step fails after the number saved', async () => {
    window.fetch = jest.fn(() => answer(200, { ok: true }));
    const user = userEvent.setup();
    const { onCloseModal } = openModal({ onMarkShipped: () => Promise.reject(new Error('no')) });
    await fillIn(user, 'FedEx', '123456789012');
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));
    expect(
      await screen.findByText(/The tracking number is saved, but the order wasn't marked shipped/)
    ).toBeInTheDocument();
    expect(onCloseModal).not.toHaveBeenCalled();
  });

  it('says so, and sends nothing to the chat, when the order step answers with an error', async () => {
    window.fetch = jest.fn(() => answer(200, { ok: true }));
    const user = userEvent.setup();
    const { onCloseModal, onSendTracking } = openModal({
      // What the order step's dispatch gives back when Sharetribe says no
      onMarkShipped: () => Promise.resolve({ error: { message: 'Rejected' } }),
    });
    await fillIn(user, 'FedEx', '123456789012');
    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }));
    expect(
      await screen.findByText(/The tracking number is saved, but the order wasn't marked shipped/)
    ).toBeInTheDocument();
    expect(onSendTracking).not.toHaveBeenCalled();
    expect(onCloseModal).not.toHaveBeenCalled();
  });

  it('tells the seller that another carrier means the 14-day timer', async () => {
    const user = userEvent.setup();
    openModal();
    expect(screen.queryByText(/can't follow tracking from other carriers/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Carrier'), 'Another carrier');
    expect(
      screen.getByText(/can't follow tracking from other carriers, so your payout is sent 14 days/)
    ).toBeInTheDocument();
  });

  it('needs a carrier and a number before it sends anything', async () => {
    window.fetch = jest.fn();
    const user = userEvent.setup();
    openModal();
    expect(screen.getByRole('button', { name: 'Mark as shipped' })).toBeDisabled();
    await user.type(screen.getByLabelText('Tracking number'), '1Z999AA10123456784');
    expect(screen.getByRole('button', { name: 'Mark as shipped' })).toBeDisabled();
    expect(window.fetch).not.toHaveBeenCalled();
  });

  it('starts with a CapeSwap label carrier and number filled in, and still waits for the seller', () => {
    window.fetch = jest.fn();
    const { onMarkShipped } = openModal({
      filledIn: { carrier: 'ups', trackingNumber: '1Z999AA10123456784' },
    });
    expect(screen.getByLabelText('Carrier')).toHaveValue('ups');
    expect(screen.getByLabelText('Tracking number')).toHaveValue('1Z999AA10123456784');
    expect(window.fetch).not.toHaveBeenCalled();
    expect(onMarkShipped).not.toHaveBeenCalled();
  });
});
