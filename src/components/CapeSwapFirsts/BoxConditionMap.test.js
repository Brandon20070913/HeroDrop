import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import BoxConditionMap, { BoxFlawsSummary } from './BoxConditionMap';
import { facePoint, pointOnBox } from './BoxDrawing';

const { screen } = testingLibrary;

const images = [1, 2, 3, 4].map(n => ({ id: { uuid: `p${n}` }, attributes: { variants: {} } }));
const flaws = [
  { face: 'front', x: 0.2, y: 0.3, type: 'dent', imageIndex: 3, note: 'Lower corner' },
  { face: 'top', x: 0.5, y: 0.5, type: 'window-scratch', imageIndex: null, note: '' },
];
const listingWith = publicData => ({
  id: { uuid: 'listing-1' },
  attributes: { publicData },
  images,
});

describe('Box drawing', () => {
  it('turns a tap back into the same face and place', () => {
    ['front', 'side', 'top'].forEach(face => {
      const { px, py } = facePoint(face, 0.25, 0.75);
      expect(pointOnBox(px, py)).toEqual({ face, x: 0.25, y: 0.75 });
    });
    expect(pointOnBox(2, 2)).toBe(null);
  });
});

describe('BoxConditionMap', () => {
  it('reads each dot as a button in reading order', () => {
    render(
      <BoxConditionMap
        listing={listingWith({ boxFlaws: flaws })}
        onManageDisableScrolling={() => null}
      />,
      {
        messages,
      }
    );
    const buttons = screen.getAllByRole('button', { name: /^Flaw/ });
    expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual([
      'Flaw 1, dent, front. See photo 4.',
      'Flaw 2, window scratch, top.',
    ]);
    const items = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(items).toEqual(['Flaw 1: Dent, front. Lower corner', 'Flaw 2: Window scratch, top.']);
  });

  it('says "Box: 2 flaws" or "Box: no flaws marked" next to the price', () => {
    const { container } = render(<BoxFlawsSummary listing={listingWith({ boxFlaws: flaws })} />, {
      messages,
    });
    expect(screen.getByRole('link', { name: 'Box: 2 flaws' })).toHaveAttribute(
      'href',
      '#box-condition'
    );
    const none = render(<BoxFlawsSummary listing={listingWith({ boxNoFlaws: true })} />, {
      messages,
    });
    expect(none.container.textContent).toBe('Box: no flaws marked');
    const off = render(<BoxFlawsSummary listing={listingWith({ boxFlaws: flaws })} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { boxMap: false }, familyMode: false } },
    });
    expect(off.container).toBeEmptyDOMElement();
    expect(container).not.toBeEmptyDOMElement();
  });

  it('shows no box map or box line on a comic, and keeps what was saved (Extra 1)', () => {
    const publicData = { categoryLevel1: 'comics', boxFlaws: flaws };
    const listing = listingWith(publicData);
    const map = render(
      <BoxConditionMap listing={listing} onManageDisableScrolling={() => null} />,
      { messages }
    );
    expect(map.container).toBeEmptyDOMElement();
    const summary = render(<BoxFlawsSummary listing={listing} />, { messages });
    expect(summary.container).toBeEmptyDOMElement();
    const noFlaws = render(
      <BoxFlawsSummary listing={listingWith({ categoryLevel1: 'comics', boxNoFlaws: true })} />,
      { messages }
    );
    expect(noFlaws.container).toBeEmptyDOMElement();
    expect(listing.attributes.publicData.boxFlaws).toBe(flaws);
  });
});
