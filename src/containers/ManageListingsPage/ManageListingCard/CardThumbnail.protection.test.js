import React from 'react';
import '@testing-library/jest-dom';

import messages from '../../../translations/en.json';
import { createOwnListing } from '../../../util/testData';
import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';

import CardThumbnail from './CardThumbnail';

const { screen } = testingLibrary;

const stateOf = (...names) => ({
  capeswapProtection: {
    protection: { on: names.reduce((all, name) => ({ ...all, [name]: true }), {}), numbers: {} },
  },
});
const holdOf = (...needs) => ({ capeswapProtectionHold: { needs, at: 'x', closed: true } });
const show = (metadata, initialState = stateOf('proofCode', 'editionLock'), state = 'closed') =>
  render(
    <CardThumbnail
      listing={createOwnListing('l1', { title: 'Daily Bugle', state, publicData: {}, metadata })}
      onOpenListing={() => null}
      onCloseListing={() => null}
      onDiscardDraft={() => null}
    />,
    { messages, initialState }
  );
const openButton = () => screen.queryByRole('button', { name: 'Open listing' });
const finishLink = () => screen.queryByRole('link', { name: 'Finish the listing: Daily Bugle' });

describe('Your listings: why the protection suite closed a listing', () => {
  it('lists what is missing, with the way to add it', () => {
    show(holdOf('proof', 'flat-lay'));
    expect(screen.getByText("This listing isn't live yet. It still needs:")).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([
      'Add the photo of your item with the code on paper.',
      'Pick or add the photo of everything laid out.',
    ]);
    expect(finishLink()).toHaveAttribute('href', '/l/daily-bugle/l1/edit/protection');
    // Opening it would only get it closed again
    expect(openButton()).toBe(null);
  });

  it('says there is nothing more to do while the team looks at the code photo', () => {
    show(holdOf('proof-waiting'));
    expect(screen.getByText(/goes live once the CapeSwap team has looked/)).toBeInTheDocument();
    expect(finishLink()).toBe(null);
    expect(openButton()).toBe(null);
  });

  it('names what the seller can do before a review, but not after the team kept it closed', () => {
    const reviewOf = state => ({ capeswapReview: { state, closedByReview: true, flags: [] } });
    const first = show({ ...holdOf('proof'), ...reviewOf('open') });
    expect(finishLink()).toBeInTheDocument();
    first.unmount();
    const waiting = show({ ...holdOf('proof-waiting'), ...reviewOf('open') });
    expect(screen.getByText(/We're checking Daily Bugle/)).toBeInTheDocument();
    waiting.unmount();
    show({ ...holdOf('proof'), ...reviewOf('kept-closed') });
    expect(finishLink()).toBe(null);
    expect(openButton()).toBe(null);
  });

  it('changes nothing while the switches are off, and for other listings', () => {
    const off = show(holdOf('proof'), {});
    expect(openButton()).toBeInTheDocument();
    expect(finishLink()).toBe(null);
    off.unmount();
    const closedBySeller = show({});
    expect(openButton()).toBeInTheDocument();
    closedBySeller.unmount();
    show(holdOf('proof'), stateOf('proofCode'), 'published');
    expect(finishLink()).toBe(null);
  });
});
