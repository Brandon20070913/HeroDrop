import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import messages from '../../../translations/en.json';
import guarantee from '../../../config/configCapeSwapGuarantee';
import GuaranteeBadge from './GuaranteeBadge';

const { screen, fireEvent } = testingLibrary;

describe('GuaranteeBadge (fix #23)', () => {
  it('opens the 3 steps, with the numbers from the guarantee settings', () => {
    render(<GuaranteeBadge />, { messages });
    const badge = screen.getByRole('button', { name: 'CapeSwap Guarantee' });
    expect(badge).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();

    fireEvent.click(badge);
    expect(badge).toHaveAttribute('aria-expanded', 'true');
    const steps = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(steps).toEqual([
      'Report a problem within 3 days of delivery, with photos.',
      'The seller has 2 days to respond, then CapeSwap decides within 2 days.',
      "Approved? Ship it back with the seller's prepaid label and get a full refund.",
    ]);
    expect(screen.getByRole('link', { name: 'Read the full rules' })).toHaveAttribute(
      'href',
      '/p/returns-and-refunds'
    );
  });

  it('says when the order is complete, in the same sentence as the help pages', () => {
    const stateWith = on => ({
      capeswapLaunchBasics: {
        switches: { payoutAfterDelivery: on },
        settings: { payoutFromVersion: on ? 3 : null },
      },
    });
    const { ORDER_COMPLETES, ORDER_COMPLETES_AFTER_DELIVERY } = require('../../../config/configOrderCompletes');

    const off = render(<GuaranteeBadge />, { messages, initialState: stateWith(false) });
    fireEvent.click(screen.getByRole('button', { name: 'CapeSwap Guarantee' }));
    expect(
      screen.getByText(
        'An order is complete when the buyer marks it received, or 14 days after the seller marks it shipped, whichever comes first.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText(ORDER_COMPLETES)).toBeInTheDocument();
    off.unmount();

    render(<GuaranteeBadge />, { messages, initialState: stateWith(true) });
    fireEvent.click(screen.getByRole('button', { name: 'CapeSwap Guarantee' }));
    expect(
      screen.getByText(
        "An order is complete when the buyer marks it received, or 3 days after tracking shows it delivered, whichever comes first. If tracking never shows it delivered, it's complete 14 days after the seller marks it shipped."
      )
    ).toBeInTheDocument();
    expect(screen.getByText(ORDER_COMPLETES_AFTER_DELIVERY)).toBeInTheDocument();
    expect(JSON.stringify(require('../../../config/configHeroDropHelp'))).toContain(
      JSON.stringify(ORDER_COMPLETES_AFTER_DELIVERY).slice(1, -1)
    );
  });

  it('keeps the steps matched with the Help page and the assistant', () => {
    const help = JSON.stringify(require('../../../config/configHeroDropHelp'));
    expect(help).toContain(`within ${guarantee.reportDays} days of delivery`);
    expect(help).toContain(`The seller has ${guarantee.sellerAnswerDays} days to answer`);
    expect(help).toContain(`CapeSwap decides within ${guarantee.decideDays} days`);
  });
});
