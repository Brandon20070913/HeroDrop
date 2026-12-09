import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import ReportListing from './ReportListing';

const { screen, userEvent, waitFor } = testingLibrary;

const LISTING = '00000000-0000-4000-8000-0000000000e1';
const listing = (state = 'published') => ({
  id: { uuid: LISTING },
  attributes: { title: 'Doctor Doom figure', state },
});
const member = { id: { uuid: 'buyer-1' }, attributes: { profile: {} } };

beforeAll(() => {
  const root = document.createElement('div');
  root.id = 'portal-root';
  document.body.appendChild(root);
});
afterEach(() => {
  delete window.fetch;
});

const renderReport = props =>
  render(
    <ReportListing
      listing={listing()}
      isOwnListing={false}
      currentUser={member}
      onManageDisableScrolling={() => null}
      {...props}
    />,
    { messages }
  );

describe('Report this listing (fix #42)', () => {
  it('sends the picked reason and thanks the member', async () => {
    const user = userEvent.setup();
    window.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true }) })
    );
    renderReport();
    await user.click(screen.getByRole('button', { name: 'Report this listing' }));
    expect(screen.getByRole('heading', { name: 'Report this listing' })).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Send report' });
    expect(send).toBeDisabled();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    await user.click(screen.getByRole('radio', { name: 'Copied photos (copyright)' }));
    await user.click(send);
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent(
      'Thanks. Our team will look at this listing.'
    );
    expect(window.fetch.mock.calls[0][0]).toContain('/api/capeswap/listing-report');
    expect(JSON.parse(window.fetch.mock.calls[0][1].body)).toEqual({
      listingId: LISTING,
      reason: 'copied-photos',
    });
  });

  it('asks a visitor to log in, or to email about rights', async () => {
    const user = userEvent.setup();
    renderReport({ currentUser: null });
    await user.click(screen.getByRole('button', { name: 'Report this listing' }));
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByText(/Own the rights to photos or a brand used here\?/)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });

  it("isn't on the seller's own listing or a closed one", () => {
    const { container: own } = renderReport({ isOwnListing: true });
    expect(own).toBeEmptyDOMElement();
    const { container: closed } = renderReport({ listing: listing('closed') });
    expect(closed).toBeEmptyDOMElement();
  });
});
