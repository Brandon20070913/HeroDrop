import React from 'react';
import '@testing-library/jest-dom';

import messages from '../../../../translations/en.json';
import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import GoldHomeCard from './GoldHomeCard';

const { screen, within } = testingLibrary;

const launch = (mode, buyingOpens = '2027-01-20') => ({
  capeswapLaunchMode: { launch: { mode, buyingOpens } },
});
const renderCard = (initialState, props) =>
  render(<GoldHomeCard titleId="gold-title" {...props} />, { messages, initialState });
const card = () => screen.getByTestId('gold-home-card');

describe('GoldHomeCard: CapeSwap Gold beside Premium on the home page', () => {
  it('says the price, that it is billed once a year, what it saves and that it renews', () => {
    renderCard(launch('sellers_only'));
    expect(within(card()).getByRole('heading', { level: 2 })).toHaveTextContent('Gold');
    expect(within(card()).getByText('$300 a year')).toBeInTheDocument();
    const lines = within(card())
      .getAllByRole('listitem')
      .map(line => line.textContent);
    expect(lines).toEqual([
      '3% off the item price on every order',
      'Billed once a year',
      'Renews yearly until canceled',
    ]);
  });

  it('says "Opens January 20" and has no join button while buying is closed', () => {
    renderCard(launch('sellers_only'));
    const opens = within(card()).getByText('Opens January 20');
    expect(opens.closest('a, button')).toBeNull();
    expect(within(card()).queryByRole('button')).toBeNull();
    // One link: how Gold works, on the membership page. None to the payment page.
    const links = within(card()).getAllByRole('link');
    expect(links.map(link => link.getAttribute('href'))).toEqual(['/premium#gold']);
    expect(links[0]).toHaveTextContent('How Gold works');
    expect(card().innerHTML).not.toContain('stripe.com');
  });

  it('leaves the day out when it is not known', () => {
    renderCard(launch('sellers_only', null));
    expect(within(card()).getByText('Opens when buying opens')).toBeInTheDocument();
  });

  it('once buying is open, its button opens the Gold card on the membership page', () => {
    renderCard(launch('open'));
    expect(within(card()).queryByText(/^Opens/)).toBeNull();
    const button = within(card()).getByRole('link');
    expect(button).toHaveTextContent('See CapeSwap Gold');
    expect(button).toHaveAttribute('href', '/premium#gold');
  });

  it('draws nothing while Gold is switched off', () => {
    const { container } = renderCard(launch('open'), { goldConfig: { goldOn: false } });
    expect(container).toBeEmptyDOMElement();
  });
});
