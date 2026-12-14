import React from 'react';
import '@testing-library/jest-dom';
import { renderToString } from 'react-dom/server';

import { IntlProvider } from '../../util/reactIntl';
import { testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';

import { FirstLoadBar, OfflineNotice, PageLoadingFallback } from './PageLoading';

const { render, screen, act } = testingLibrary;

const withIntl = ui => (
  <IntlProvider locale="en" messages={messages}>
    {ui}
  </IntlProvider>
);

const setOnLine = value =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });

// User friction #9: nothing showed that a page was still working, and offline failed silently
describe('page loading signs', () => {
  afterEach(() => setOnLine(true));

  it('leaves the loading line out where the server did not draw it', () => {
    expect(renderToString(<FirstLoadBar />)).toBe('');
  });

  it("keeps the server's loading line for the first draw, then drops it", () => {
    const serverLine = document.createElement('div');
    serverLine.id = 'first-load-bar';
    document.body.appendChild(serverLine);

    expect(renderToString(<FirstLoadBar />)).toContain('id="first-load-bar"');
    const { container } = render(<FirstLoadBar />);
    expect(container).toBeEmptyDOMElement();

    serverLine.remove();
  });

  it('shows a spinner with words while a page is downloading, but not in the server page', () => {
    expect(renderToString(withIntl(<PageLoadingFallback />))).toBe('');
    render(withIntl(<PageLoadingFallback />));
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  });

  it('says so while the device is offline, and goes away when it is back', () => {
    render(withIntl(<OfflineNotice />));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    setOnLine(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent("You're offline.");

    setOnLine(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
