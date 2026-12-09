import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import messages from '../../../../translations/en.json';
import PhotoRequestsPanel from './PhotoRequestsPanel';

const { screen } = testingLibrary;

const hoursAgo = h => new Date(Date.now() - h * 3600 * 1000).toISOString();
const request = (id, angle, extra = {}) => ({
  id,
  angle,
  note: '',
  count: 1,
  createdAt: hoursAgo(2),
  status: 'open',
  ...extra,
});
const listingWith = (photoRequests, state = 'published') => ({
  id: { uuid: '00000000-0000-4000-8000-0000000000a1' },
  attributes: { state, publicData: {}, metadata: { photoRequests } },
  images: [],
});

describe('PhotoRequestsPanel (2) on the photos step', () => {
  it('lists the open requests with their note, count and an "Add photo" button', () => {
    const listing = listingWith([
      request('aaaaaa111111', 'feet', { note: 'Left foot paint', count: 2 }),
      request('aaaaaa222222', 'back', { status: 'answered' }),
      request('aaaaaa333333', 'flaw', { createdAt: hoursAgo(24 * 8) }),
    ]);
    render(<PhotoRequestsPanel listing={listing} />, { messages });
    expect(screen.getByRole('heading', { name: 'Photo requests' })).toBeInTheDocument();
    expect(screen.getByText('Feet or base')).toBeInTheDocument();
    expect(screen.getByText('Note: "Left foot paint"')).toBeInTheDocument();
    expect(screen.getByText(/^Asked by 2 buyers · closes /)).toBeInTheDocument();
    expect(screen.getByLabelText('Add photo: Feet or base')).toBeInTheDocument();
    expect(screen.queryByText('Back')).not.toBeInTheDocument();
    expect(screen.queryByText('Close-up of a flaw')).not.toBeInTheDocument();
  });

  it('is hidden with nothing open, on a draft, and while switched off', () => {
    const { container, rerender } = render(<PhotoRequestsPanel listing={listingWith([])} />, {
      messages,
    });
    expect(container).toBeEmptyDOMElement();
    rerender(
      <PhotoRequestsPanel listing={listingWith([request('aaaaaa111111', 'feet')], 'draft')} />
    );
    expect(container).toBeEmptyDOMElement();
    const off = render(
      <PhotoRequestsPanel listing={listingWith([request('aaaaaa111111', 'feet')])} />,
      {
        messages,
        initialState: { capeswapFirsts: { switches: { photoRequest: false }, familyMode: false } },
      }
    );
    expect(off.container).toBeEmptyDOMElement();
  });
});
