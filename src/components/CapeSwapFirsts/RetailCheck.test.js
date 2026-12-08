import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import RetailCheck from './RetailCheck';

const { screen } = testingLibrary;
const { Money } = sdkTypes;

describe('RetailCheck', () => {
  it('shows "15% above retail" for a $270 item that was $235 new', () => {
    render(
      <RetailCheck
        price={new Money(27000, 'USD')}
        publicData={{ retailPrice: 23500, releaseYear: 2019 }}
      />,
      { messages }
    );
    expect(
      screen.getByText(
        (_, el) =>
          el.tagName === 'P' &&
          el.textContent === 'Released at $235 in 2019. This one is 15% above retail.'
      )
    ).toBeInTheDocument();
  });

  it('says "About the retail price" within 2%, and below retail', () => {
    const { container, rerender } = render(
      <RetailCheck price={new Money(23900, 'USD')} publicData={{ retailPrice: 23500 }} />,
      { messages }
    );
    expect(container.textContent).toBe('Released at $235. About the retail price.');
    rerender(<RetailCheck price={new Money(20000, 'USD')} publicData={{ retailPrice: 23500 }} />);
    expect(container.textContent).toContain('This one is 15% below retail.');
  });

  it('is hidden without a retail price, and while switched off', () => {
    const { container } = render(
      <RetailCheck price={new Money(27000, 'USD')} publicData={{ releaseYear: 2019 }} />
    );
    expect(container).toBeEmptyDOMElement();

    const off = render(
      <RetailCheck price={new Money(27000, 'USD')} publicData={{ retailPrice: 23500 }} />,
      { initialState: { capeswapFirsts: { switches: { retailCheck: false }, familyMode: false } } }
    );
    expect(off.container).toBeEmptyDOMElement();
  });
});
