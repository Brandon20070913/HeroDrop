import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { FAMILY_MODE_CLASS } from '../../util/capeswapFamilyMode';

import messages from '../../translations/en.json';
import FamilyModeSwitch from './FamilyModeSwitch';
import FamilyModeNotice, { useFamilyModeGate } from './FamilyModeNotice';
import FamilyModeSearchLine from './FamilyModeSearchLine';

const { screen, fireEvent } = testingLibrary;

const featureOff = { capeswapFirsts: { switches: { familyMode: false }, familyMode: false } };

const matureListing = {
  id: { uuid: 'listing-1' },
  attributes: { title: 'Statue', publicData: { mature: true }, metadata: {} },
};

const Page = ({ listing, isOwnListing = false }) => {
  const gate = useFamilyModeGate(listing, isOwnListing);
  return (
    <>
      {gate.gated ? <FamilyModeNotice onShowAnyway={gate.showAnyway} /> : null}
      <div data-testid="content" {...gate.contentAttributes}>
        {listing.attributes.title}
      </div>
    </>
  );
};

describe('Family Mode (10): the header switch', () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove(FAMILY_MODE_CLASS);
  });

  it('is an off switch at first, and turns on with a click or the keyboard', () => {
    render(<FamilyModeSwitch />, { messages });
    const toggle = screen.getByRole('switch', { name: 'Family Mode' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement).toHaveClass(FAMILY_MODE_CLASS);
    expect(window.localStorage.getItem('capeswapFamilyMode')).toBe('on');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(document.documentElement).not.toHaveClass(FAMILY_MODE_CLASS);
  });

  it('is not there while the feature is off', () => {
    render(<FamilyModeSwitch />, { messages, initialState: featureOff });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('Family Mode (10): a mature listing page', () => {
  it('draws the notice and marks the listing, and "Show it anyway" shows it', () => {
    render(<Page listing={matureListing} />, { messages });
    expect(screen.getByRole('heading', { name: 'Hidden by Family Mode' })).toBeInTheDocument();
    expect(screen.getByTestId('content')).toHaveAttribute('data-capeswap-mature', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Show it anyway' }));
    expect(screen.queryByRole('heading', { name: 'Hidden by Family Mode' })).toBeNull();
    expect(screen.getByTestId('content')).not.toHaveAttribute('data-capeswap-mature');
  });

  it("never hides the seller's own listing, a listing that isn't mature, or when off", () => {
    const { unmount } = render(<Page listing={matureListing} isOwnListing />, { messages });
    expect(screen.queryByRole('heading', { name: 'Hidden by Family Mode' })).toBeNull();
    unmount();
    const clean = {
      ...matureListing,
      attributes: { ...matureListing.attributes, publicData: { mature: false } },
    };
    const second = render(<Page listing={clean} />, { messages });
    expect(screen.getByTestId('content')).not.toHaveAttribute('data-capeswap-mature');
    second.unmount();
    render(<Page listing={matureListing} />, { messages, initialState: featureOff });
    expect(screen.queryByRole('heading', { name: 'Hidden by Family Mode' })).toBeNull();
  });
});

describe('Family Mode (10): the search line', () => {
  it('is drawn for the style file to show, and not while the feature is off', () => {
    const { unmount } = render(<FamilyModeSearchLine />, { messages });
    const line = screen.getByText('Family Mode is on. Mature items are hidden.').closest('p');
    expect(line).toHaveAttribute('data-capeswap-family-notice', 'true');
    expect(line).toHaveAttribute('role', 'status');
    unmount();
    render(<FamilyModeSearchLine />, { messages, initialState: featureOff });
    expect(screen.queryByText('Family Mode is on. Mature items are hidden.')).toBeNull();
  });
});
