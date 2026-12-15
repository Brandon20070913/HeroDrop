import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import RetailCheck from './RetailCheck';

const { screen } = testingLibrary;
const { Money } = sdkTypes;

// A release year this many years ago (the percent shows up to 5 years ago)
const yearsAgo = n => new Date().getFullYear() - n;

describe('RetailCheck', () => {
  it('shows "15% above retail" for a $270 item that was $235 new', () => {
    const year = yearsAgo(2);
    render(
      <RetailCheck
        price={new Money(27000, 'USD')}
        publicData={{ retailPrice: 23500, releaseYear: year }}
      />,
      { messages }
    );
    expect(
      screen.getByText(
        (_, el) =>
          el.tagName === 'P' &&
          el.textContent === `Released at $235 in ${year}. This one is 15% above retail.`
      )
    ).toBeInTheDocument();
  });

  it('shows only the first line for a 1991 comic at $500 that was $1.50 new', () => {
    const { container } = render(
      <RetailCheck
        price={new Money(50000, 'USD')}
        publicData={{ retailPrice: 150, releaseYear: 1991 }}
      />,
      { messages }
    );
    expect(container.textContent).toBe('Released at $1.50 in 1991.');
  });

  it('shows only the first line when released more than 5 years ago', () => {
    const { container, rerender } = render(
      <RetailCheck
        price={new Money(27000, 'USD')}
        publicData={{ retailPrice: 23500, releaseYear: yearsAgo(6) }}
      />,
      { messages }
    );
    expect(container.textContent).toBe(`Released at $235 in ${yearsAgo(6)}.`);
    // Exactly 5 years ago still shows the percent
    rerender(
      <RetailCheck
        price={new Money(27000, 'USD')}
        publicData={{ retailPrice: 23500, releaseYear: yearsAgo(5) }}
      />
    );
    expect(container.textContent).toBe(
      `Released at $235 in ${yearsAgo(5)}. This one is 15% above retail.`
    );
  });

  it('shows only the first line over 300% above retail, and up to 300% the percent', () => {
    const { container, rerender } = render(
      <RetailCheck price={new Money(40100, 'USD')} publicData={{ retailPrice: 10000 }} />,
      { messages }
    );
    expect(container.textContent).toBe('Released at $100.');
    rerender(<RetailCheck price={new Money(40000, 'USD')} publicData={{ retailPrice: 10000 }} />);
    expect(container.textContent).toBe('Released at $100. This one is 300% above retail.');
  });

  it('writes a large retail price with a thousands separator', () => {
    const { container } = render(
      <RetailCheck
        price={new Money(250000, 'USD')}
        publicData={{ retailPrice: 150000, releaseYear: yearsAgo(1) }}
      />,
      { messages }
    );
    expect(container.textContent).toBe(
      `Released at $1,500 in ${yearsAgo(1)}. This one is 67% above retail.`
    );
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
