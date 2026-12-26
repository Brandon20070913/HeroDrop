import React from 'react';
import '@testing-library/jest-dom';

import { createCurrentUser } from '../../util/testData';
import {
  getRouteConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import messages from '../../translations/en.json';

import CartReminderCard from '../CapeSwapReviewPage/CartReminderCard';
import { CapeSwapEmailSettingsPage, cartEmailsOffFor } from './CapeSwapEmailSettingsPage';

const { screen, userEvent, waitFor } = testingLibrary;

const answer = (body, status = 200) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve({ ok: status < 400, ...body }),
  });

// The calls this page made to one of this site's own addresses (the page's header makes others)
const callsTo = path => window.fetch.mock.calls.filter(call => `${call[0]}`.includes(path));

const member = (privateData, metadata) => {
  const user = createCurrentUser('buyer-1');
  return {
    ...user,
    attributes: {
      ...user.attributes,
      profile: {
        ...user.attributes.profile,
        privateData: privateData || {},
        metadata: metadata || {},
      },
    },
  };
};

const renderPage = ({ search = '', currentUser = null, alertsOn = false } = {}) =>
  render(<CapeSwapEmailSettingsPage location={{ pathname: '/email-settings', search }} />, {
    messages,
    routeConfiguration: getRouteConfiguration(),
    initialState: {
      user: { currentUser, currentUserHasListings: false, sendVerificationEmailInProgress: false },
      auth: { isAuthenticated: !!currentUser },
      capeswapBuying: { switches: { alerts: alertsOn } },
    },
  });

afterEach(() => {
  delete window.fetch;
});

describe('Email settings (Cart reminder email, 22 features, 11)', () => {
  it('stops cart emails from an email’s link with one button, without signing in', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ list: 'cart' }));
    renderPage({ search: '?u=00000000-0000-4000-8000-0000000000b1&l=cart&t=abc123' });

    // Opening the link changes nothing by itself
    expect(callsTo('/api/capeswap/email/')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Stop cart reminder emails' }));
    expect(
      await screen.findByText('Done. You will get no more cart reminder emails.')
    ).toBeInTheDocument();
    const [call] = callsTo('/api/capeswap/email/unsubscribe');
    expect(JSON.parse(call[1].body)).toEqual({
      u: '00000000-0000-4000-8000-0000000000b1',
      l: 'cart',
      t: 'abc123',
    });
  });

  it('says so when the link does not work', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ error: 'bad-request' }, 400));
    renderPage({ search: '?u=someone&l=cart&t=wrong' });
    await user.click(screen.getByRole('button', { name: 'Stop cart reminder emails' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This link did not work.');
  });

  it('lets a signed-in member turn cart emails off and back on', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ cart: false }));
    renderPage({ currentUser: member() });
    expect(await screen.findByTestId('cart-emails-state')).toHaveTextContent(
      'Cart reminder emails are on.'
    );
    await user.click(screen.getByRole('button', { name: 'Turn off cart reminders' }));
    await waitFor(() =>
      expect(screen.getByTestId('cart-emails-state')).toHaveTextContent(
        'Cart reminder emails are off.'
      )
    );
    const [call] = callsTo('/api/capeswap/email/preferences');
    expect(JSON.parse(call[1].body)).toEqual({ cart: false });
    expect(screen.getByRole('button', { name: 'Turn on cart reminders' })).toBeInTheDocument();
  });

  it('reads what the server saved, and asks a visitor to sign in', async () => {
    expect(cartEmailsOffFor(member({ capeswapEmailOff: { cart: true } }))).toBe(true);
    expect(cartEmailsOffFor(member())).toBe(false);
    // Switched off before the choices were kept private: still off, whatever the other place says
    const before = { capeswapEmailOff: { cart: true } };
    expect(cartEmailsOffFor(member({}, before))).toBe(true);
    expect(cartEmailsOffFor(member({ capeswapEmailOff: { cart: false } }, before))).toBe(true);
    renderPage({ currentUser: member({ capeswapEmailOff: { cart: true } }) });
    expect(await screen.findByTestId('cart-emails-state')).toHaveTextContent(
      'Cart reminder emails are off.'
    );
  });

  it('asks a visitor without a link to sign in', async () => {
    renderPage();
    expect(await screen.findByText('Sign in to change your email settings.')).toBeInTheDocument();
  });
});

describe('Email settings: alert emails (Build 7, ALERTS)', () => {
  it('stops alert emails from an alert email’s link with one button, without signing in', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ list: 'alerts' }));
    renderPage({ search: '?u=00000000-0000-4000-8000-0000000000b1&l=alerts&t=abc123' });

    expect(screen.getByRole('heading', { name: 'Alert emails' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Stop alert emails for your CapeSwap account? Your finds still show on your Alerts page, and emails about your orders still reach you.'
      )
    ).toBeInTheDocument();
    // Opening the link changes nothing by itself
    expect(callsTo('/api/capeswap/email/')).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Stop alert emails' }));
    expect(await screen.findByText('Done. You will get no more alert emails.')).toBeInTheDocument();
    const [call] = callsTo('/api/capeswap/email/unsubscribe');
    expect(JSON.parse(call[1].body)).toEqual({
      u: '00000000-0000-4000-8000-0000000000b1',
      l: 'alerts',
      t: 'abc123',
    });
  });

  it('lets a signed-in member turn alert emails off, apart from cart emails', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() => answer({ alerts: false }));
    renderPage({ currentUser: member(), alertsOn: true });
    expect(await screen.findByTestId('alerts-emails-state')).toHaveTextContent(
      'Alert emails are on.'
    );
    await user.click(screen.getByRole('button', { name: 'Turn off alert emails' }));
    await waitFor(() =>
      expect(screen.getByTestId('alerts-emails-state')).toHaveTextContent('Alert emails are off.')
    );
    const [call] = callsTo('/api/capeswap/email/preferences');
    expect(JSON.parse(call[1].body)).toEqual({ alerts: false });
    expect(screen.getByTestId('cart-emails-state')).toHaveTextContent(
      'Cart reminder emails are on.'
    );
  });

  it('reads what the server saved for alert emails', async () => {
    renderPage({ currentUser: member({ capeswapEmailOff: { alerts: true } }), alertsOn: true });
    expect(await screen.findByTestId('alerts-emails-state')).toHaveTextContent(
      'Alert emails are off.'
    );
    expect(screen.getByRole('button', { name: 'Turn on alert emails' })).toBeInTheDocument();
  });

  it('shows no alert setting while ALERTS is off', async () => {
    renderPage({ currentUser: member() });
    expect(await screen.findByTestId('cart-emails-state')).toBeInTheDocument();
    expect(screen.queryByTestId('alerts-emails-state')).not.toBeInTheDocument();
  });
});

describe('Admin page: cart reminder emails', () => {
  it('says no email service is connected, and shows the email for the admin’s cart', async () => {
    const user = userEvent.setup();
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() =>
        answer({ on: true, notRunning: 'no-email-service', service: null, practiceRun: false })
      )
      .mockImplementationOnce(() =>
        answer({
          subject: 'An item is still in your CapeSwap cart',
          text: 'Hi Sam,\n- Ring',
          items: 1,
        })
      );
    render(<CartReminderCard />, { messages });
    expect(
      await screen.findByText(
        'No email service is connected yet, so no cart reminder emails are sent.'
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId('cart-reminder-last-look')).toHaveTextContent(
      'The server has not looked at the carts yet.'
    );
    await user.click(screen.getByRole('button', { name: 'Show the email for my cart' }));
    const preview = await screen.findByTestId('cart-reminder-preview');
    expect(preview).toHaveTextContent('Subject: An item is still in your CapeSwap cart');
    expect(preview).toHaveTextContent('- Ring');
    // Nothing can be sent without a real email service
    expect(screen.queryByRole('button', { name: 'Send this email to me' })).not.toBeInTheDocument();
  });

  it('says what is still missing once Resend is chosen', async () => {
    window.fetch = jest.fn(() =>
      answer({ on: true, service: null, chosen: 'Resend', keySet: false, fromSet: false })
    );
    const first = render(<CartReminderCard />, { messages });
    expect(
      await screen.findByText(
        'Resend is chosen, but its API key is not set on the server, so nothing is sent.'
      )
    ).toBeInTheDocument();
    first.unmount();

    window.fetch = jest.fn(() =>
      answer({ on: true, service: null, chosen: 'Resend', keySet: true, fromSet: false })
    );
    const second = render(<CartReminderCard />, { messages });
    expect(
      await screen.findByText(
        'Resend is chosen, but the "from" address is not set, so nothing is sent.'
      )
    ).toBeInTheDocument();
    second.unmount();

    window.fetch = jest.fn(() =>
      answer({ on: true, service: null, chosen: 'Resend', keySet: true, fromSet: true })
    );
    render(<CartReminderCard />, { messages });
    expect(
      await screen.findByText(
        'The postal address for the bottom of the email is not set, so nothing is sent.'
      )
    ).toBeInTheDocument();
  });

  it('sends the admin the email through Resend, and passes on a refusal', async () => {
    const user = userEvent.setup();
    const ready = {
      on: true,
      service: 'Resend',
      chosen: 'Resend',
      keySet: true,
      fromSet: true,
      postalSet: true,
      lastRun: { at: '2026-12-09T18:00:00.000Z', carts: 4, emailed: 1, halted: 'quota' },
    };
    window.fetch = jest
      .fn()
      .mockImplementationOnce(() => answer(ready))
      .mockImplementationOnce(() =>
        answer({ subject: 'An item is still in your cart', text: '- Ring', items: 1 })
      )
      .mockImplementationOnce(() => answer({ sent: true }))
      .mockImplementationOnce(() =>
        answer(
          {
            error: 'failed',
            reason: 'refused',
            service: 'Resend',
            detail: 'The capeswap.test domain is not verified.',
          },
          502
        )
      );
    render(<CartReminderCard />, { messages });
    expect(await screen.findByText('Emails are sent through Resend.')).toBeInTheDocument();
    expect(
      screen.getByText(/The email service reached its sending limit during the last look\./)
    ).toBeInTheDocument();
    // The send button comes with the preview, so the admin reads the email first
    expect(screen.queryByRole('button', { name: 'Send this email to me' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show the email for my cart' }));
    await user.click(await screen.findByRole('button', { name: 'Send this email to me' }));
    expect(
      await screen.findByText('Sent. Check your inbox, and the spam folder too.')
    ).toBeInTheDocument();
    expect(window.fetch.mock.calls[2][0]).toContain('/api/capeswap/admin/cart-reminders/test');

    await user.click(screen.getByRole('button', { name: 'Send this email to me' }));
    expect(
      await screen.findByText(
        'Resend did not take the email: The capeswap.test domain is not verified.'
      )
    ).toBeInTheDocument();
  });

  it('shows the last look’s counts in a practice run, and nothing while the feature is off', async () => {
    window.fetch = jest.fn(() =>
      answer({
        on: true,
        service: 'log',
        practiceRun: true,
        lastRun: { at: '2026-12-09T18:00:00.000Z', carts: 3, emailed: 0, wouldEmail: 2 },
      })
    );
    render(<CartReminderCard />, { messages });
    expect(await screen.findByTestId('cart-reminder-last-look')).toHaveTextContent(
      /3 carts with items, 0 emails sent, 2 would have been sent\./
    );
    expect(screen.getByText(/Practice run/)).toBeInTheDocument();

    window.fetch = jest.fn();
    render(<CartReminderCard />, {
      messages,
      initialState: { capeswapFeatures22: { switches: { cartReminder: false } } },
    });
    expect(window.fetch).not.toHaveBeenCalled();
  });
});
