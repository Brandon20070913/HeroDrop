/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Sold" switch above the search results, and
 * how the page address is read for it. In tests a message shows as its own name.
 */
import React from 'react';
import '@testing-library/jest-dom';

import {
  renderWithProviders as render,
  testingLibrary,
  getDefaultConfiguration,
  getRouteConfiguration,
} from '../../../util/testHelpers';

import SoldToggle from './SoldToggle';
import { SOLD_PARAM, isSoldChosen, soldFiltersOf, withPage, withSold } from './soldParam';

const { screen, userEvent } = testingLibrary;

const routeConfiguration = getRouteConfiguration(getDefaultConfiguration().layout);

const PRICE_CHECK_ON = { capeswapBuying: { switches: { buyerPriceCheck: true } } };
const PRICE_CHECK_OFF = { capeswapBuying: { switches: { buyerPriceCheck: false } } };
const FAMILY_MODE_ON = { capeswapFirsts: { switches: { familyMode: true }, familyMode: true } };

const renderToggle = (search, initialState = PRICE_CHECK_ON, pathname = '/s') => {
  const history = { push: jest.fn(), replace: jest.fn() };
  render(
    <SoldToggle
      location={{ pathname, search }}
      history={history}
      routeConfiguration={routeConfiguration}
    />,
    { initialState, routeConfiguration }
  );
  return history;
};

const theToggle = () => screen.queryByRole('button', { name: 'HeroDrop.priceCheck.sold.toggle' });

describe('the "Sold" switch on search (Price Check)', () => {
  it('is not there while Price Check is off, even with sold=1 in the address', () => {
    renderToggle('?keywords=lego&sold=1', PRICE_CHECK_OFF);
    expect(theToggle()).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is not there without the server’s switches at all', () => {
    renderToggle('?sold=1', {});
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows not pressed, and a press adds sold=1 and drops the page number', async () => {
    const history = renderToggle('?keywords=lego&pub_universe=has_any%3Amarvel%2Cdc&page=3');
    expect(theToggle()).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(theToggle());
    expect(history.push).toHaveBeenCalledTimes(1);
    const address = history.push.mock.calls[0][0];
    expect(address.startsWith('/s?')).toBe(true);
    const params = new URLSearchParams(address.split('?')[1]);
    expect(params.get('sold')).toBe('1');
    expect(params.get('page')).toBe(null);
    expect(params.get('keywords')).toBe('lego');
    expect(params.get('pub_universe')).toBe('has_any:marvel,dc');
  });

  it('shows pressed when the address has sold=1, and a press takes sold and the page out', async () => {
    const history = renderToggle('?keywords=lego&sold=1&page=2');
    expect(theToggle()).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(theToggle());
    expect(history.push).toHaveBeenCalledWith('/s?keywords=lego');
  });

  it('can be pressed from the keyboard', async () => {
    const history = renderToggle('');
    await userEvent.tab();
    expect(theToggle()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(history.push).toHaveBeenCalledWith('/s?sold=1');
  });

  it('keeps the listing type of the address it is on', async () => {
    const history = renderToggle('?keywords=lego', PRICE_CHECK_ON, '/s/sell-comics');
    await userEvent.click(theToggle());
    expect(history.push).toHaveBeenCalledWith('/s/sell-comics?keywords=lego&sold=1');
  });

  it('is not offered while the visitor has Family Mode on', () => {
    renderToggle('?sold=1', { ...PRICE_CHECK_ON, ...FAMILY_MODE_ON });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('reading the address for the "Sold" switch', () => {
  it('names the value "sold" and reads only "1" as on', () => {
    expect(SOLD_PARAM).toBe('sold');
    expect(isSoldChosen('?sold=1')).toBe(true);
    expect(isSoldChosen('?keywords=x&sold=1&page=2')).toBe(true);
    expect(isSoldChosen({ sold: 1 })).toBe(true);
    expect(isSoldChosen('?sold=true')).toBe(false);
    expect(isSoldChosen('?sold=0')).toBe(false);
    expect(isSoldChosen('?keywords=sold')).toBe(false);
    expect(isSoldChosen('')).toBe(false);
    expect(isSoldChosen(undefined)).toBe(false);
  });

  it('asks for sold items with the search’s category, universe, condition, words and page', () => {
    expect(
      soldFiltersOf(
        '?keywords=spider%20man&pub_categoryLevel1=comics&pub_categoryLevel2=modern' +
          '&pub_universe=has_any%3Amarvel%2Cdc&pub_condition=has_all%3Avery-good%2Clike-new' +
          '&price=10%2C50&sort=price&sold=1&page=2'
      )
    ).toEqual({
      category: 'comics',
      universe: 'marvel,dc',
      condition: 'very-good,like-new',
      keywords: 'spider man',
      page: '2',
    });
    // Nothing picked: nothing asked. A search of only digits is still words.
    expect(soldFiltersOf('?sold=1')).toEqual({
      category: '',
      universe: '',
      condition: '',
      keywords: '',
      page: '',
    });
    expect(soldFiltersOf('?keywords=75192&pub_universe=marvel&page=1').keywords).toBe('75192');
    expect(soldFiltersOf('?pub_universe=marvel').universe).toBe('marvel');
    expect(soldFiltersOf('?page=abc').page).toBe('');
  });

  it('turns the switch on and off, and changes the page, without touching the rest', () => {
    expect(withSold('?keywords=lego&page=4', true)).toEqual({ keywords: 'lego', sold: '1' });
    expect(withSold('?keywords=lego&sold=1&page=4', false)).toEqual({ keywords: 'lego' });
    expect(withPage('?keywords=lego&sold=1', 3)).toEqual({ keywords: 'lego', sold: 1, page: 3 });
    expect(withPage('?keywords=lego&sold=1&page=2', 1)).toEqual({ keywords: 'lego', sold: 1 });
  });
});
