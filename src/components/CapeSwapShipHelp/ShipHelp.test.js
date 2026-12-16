import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import ShipHelp, { trackingFromInput } from './ShipHelp';

const { screen, userEvent, waitFor } = testingLibrary;

const listingOf = (publicData, amount = 4000) => ({
  id: { uuid: 'listing-1' },
  type: 'listing',
  attributes: { title: 'Item', publicData, price: { amount, currency: 'USD' } },
});

describe('ShipHelp (fix #31)', () => {
  it('reads USPS, UPS and FedEx numbers, with spaces or dashes', () => {
    expect(trackingFromInput('9400 1000 0000 0000 0000 00')).toEqual({
      number: '9400100000000000000000',
      carrier: 'usps',
    });
    expect(trackingFromInput('1z999aa10123456784')).toEqual({
      number: '1Z999AA10123456784',
      carrier: 'ups',
    });
    expect(trackingFromInput('1234-5678-9012')).toEqual({
      number: '123456789012',
      carrier: 'fedex',
    });
    expect(trackingFromInput('hello')).toBeNull();
    expect(trackingFromInput('')).toBeNull();
  });

  it('links the label pages and gives the packing tip for the item type', () => {
    render(<ShipHelp listing={listingOf({ categoryLevel1: 'comics' })} onSendTracking={null} />, {
      messages,
    });
    expect(screen.getByRole('heading', { name: 'Time to ship' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'USPS label page, opens in a new tab' })
    ).toHaveAttribute('href', 'https://cns.usps.com/');
    expect(screen.getByRole('link', { name: 'UPS label page, opens in a new tab' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'FedEx label page, opens in a new tab' })).toBeTruthy();
    expect(screen.getByText(/Put the comic in a bag and board/)).toBeInTheDocument();
    // No chat, no tracking box
    expect(screen.queryByLabelText('Tracking number')).toBeNull();
  });

  it('sends the tracking number to the buyer as a chat message', async () => {
    const user = userEvent.setup();
    const sent = [];
    const onSendTracking = text => {
      sent.push(text);
      return Promise.resolve({ payload: { uuid: 'message-1' } });
    };
    render(
      <ShipHelp
        listing={listingOf({ categoryLevel1: 'statues' })}
        onSendTracking={onSendTracking}
      />,
      { messages }
    );
    const box = screen.getByLabelText('Tracking number');
    await user.type(box, 'not a number');
    await user.click(screen.getByRole('button', { name: 'Send to buyer' }));
    expect(screen.getByText(/doesn't look like a USPS, UPS or FedEx/)).toBeInTheDocument();
    expect(sent).toEqual([]);

    await user.clear(box);
    await user.type(box, '1Z999AA10123456784');
    await user.click(screen.getByRole('button', { name: 'Send to buyer' }));
    await waitFor(() =>
      expect(screen.getByText('Sent. The buyer can follow it from the order chat.')).toBeTruthy()
    );
    expect(sent).toEqual(["Here's the UPS tracking number for your order: 1Z999AA10123456784"]);
    expect(box).toHaveValue('');
  });

  it('starts with a CapeSwap label tracking number filled in (the seller still sends it)', async () => {
    const user = userEvent.setup();
    const sent = [];
    render(
      <ShipHelp
        listing={listingOf({ categoryLevel1: 'statues' })}
        onSendTracking={text => {
          sent.push(text);
          return Promise.resolve({ payload: { uuid: 'message-1' } });
        }}
        filledTracking={{ carrier: 'usps', trackingNumber: '9400100000000000000000' }}
      />,
      { messages }
    );
    expect(screen.getByLabelText('Tracking number')).toHaveValue('9400100000000000000000');
    expect(sent).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Send to buyer' }));
    await waitFor(() =>
      expect(sent).toEqual([
        "Here's the USPS tracking number for your order: 9400100000000000000000",
      ])
    );
  });

  it('empties the box when the CapeSwap label is cancelled, unless the seller changed it', async () => {
    const user = userEvent.setup();
    const shipHelp = filledTracking => (
      <ShipHelp
        listing={listingOf({ categoryLevel1: 'statues' })}
        onSendTracking={() => Promise.resolve({ payload: { uuid: 'message-1' } })}
        filledTracking={filledTracking}
      />
    );
    const label = { carrier: 'ups', trackingNumber: '1Z999AA10123456784' };
    const { rerender } = render(shipHelp(label), { messages });
    expect(screen.getByLabelText('Tracking number')).toHaveValue('1Z999AA10123456784');
    rerender(shipHelp(null));
    expect(screen.getByLabelText('Tracking number')).toHaveValue('');

    // A number the seller typed over the label's stays
    rerender(shipHelp(label));
    expect(screen.getByLabelText('Tracking number')).toHaveValue('1Z999AA10123456784');
    await user.clear(screen.getByLabelText('Tracking number'));
    await user.type(screen.getByLabelText('Tracking number'), '9400100000000000000000');
    rerender(shipHelp(null));
    expect(screen.getByLabelText('Tracking number')).toHaveValue('9400100000000000000000');
  });
});
