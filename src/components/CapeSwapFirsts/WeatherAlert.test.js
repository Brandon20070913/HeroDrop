import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import WeatherAlert from './WeatherAlert';

const { screen, userEvent, waitFor } = testingLibrary;

const TX = '00000000-0000-4000-8000-0000000000f1';

const answer = body =>
  Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, ...body }) });

afterEach(() => {
  delete window.fetch;
});

describe('Heat & Rain Alert (14) on the order page', () => {
  it('tells the seller about heat and rain, in words for the day', async () => {
    window.fetch = jest.fn(() =>
      answer({
        alert: {
          heat: { tempF: 104, place: 'Phoenix', day: '2026-12-10' },
          rain: { percent: 70, day: '2026-12-11' },
        },
        needsShipFromZip: false,
      })
    );
    render(<WeatherAlert transactionId={TX} transactionRole="provider" />, { messages });
    expect(
      await screen.findByText(
        "Heat alert: 104°F in Phoenix on Thursday. Ship early in the week so it doesn't sit in a hot truck over the weekend, and keep the item away from the box walls."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText('Rain expected Friday. Bag the item before boxing.')
    ).toBeInTheDocument();
    expect(window.fetch.mock.calls[0][0]).toContain(`/api/firsts/weather?transactionId=${TX}`);
  });

  it('asks the seller for a ship-from ZIP once, then checks again', async () => {
    const user = userEvent.setup();
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer({ alert: null, needsShipFromZip: true }))
      .mockImplementationOnce(() => answer({ zip: '85003' }))
      .mockImplementationOnce(() => answer({ alert: null, needsShipFromZip: false }));
    render(<WeatherAlert transactionId={TX} transactionRole="provider" />, { messages });
    const zip = await screen.findByLabelText('Your ship-from ZIP code');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a 5-digit US ZIP code.');
    await user.type(zip, '85003');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(window.fetch.mock.calls[1][1].body)).toEqual({ zip: '85003' });
    await waitFor(() =>
      expect(screen.queryByLabelText('Your ship-from ZIP code')).not.toBeInTheDocument()
    );
  });

  it('shows nothing when the forecast had nothing to say (or failed)', async () => {
    window.fetch = jest.fn(() => answer({ alert: null, needsShipFromZip: false }));
    const { container } = render(<WeatherAlert transactionId={TX} transactionRole="provider" />, {
      messages,
    });
    await waitFor(() => expect(window.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('tells the buyer once an alert showed, and nothing while switched off', () => {
    const metadata = { weatherAlert: { heat: null, rain: { percent: 70, day: '2026-12-11' } } };
    const buyer = render(
      <WeatherAlert transactionId={TX} transactionRole="customer" metadata={metadata} />,
      { messages }
    );
    expect(buyer.container.textContent).toBe(
      'Your seller is timing this shipment around the weather.'
    );
    const none = render(
      <WeatherAlert transactionId={TX} transactionRole="customer" metadata={{}} />,
      {
        messages,
      }
    );
    expect(none.container).toBeEmptyDOMElement();
    window.fetch = jest.fn();
    const off = render(<WeatherAlert transactionId={TX} transactionRole="provider" />, {
      messages,
      initialState: { capeswapFirsts: { switches: { weatherAlert: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
    expect(window.fetch).not.toHaveBeenCalled();
  });
});
