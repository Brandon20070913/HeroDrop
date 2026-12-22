import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import configCapeSwapSellerHelp from '../../config/configCapeSwapSellerHelp';
import { splitLinks } from '../CustomerServicePage/CustomerServicePage.helpers';

import SellerHelpPage from './SellerHelpPage';

const { screen, within } = testingLibrary;

const allLines = answer =>
  (answer || []).reduce((all, line) => all.concat(Array.isArray(line) ? line : [line]), []);

describe('SellerHelpPage (fix #40)', () => {
  it('lists the 16 questions, each a link to its answer', () => {
    render(<SellerHelpPage />);
    const { questions } = configCapeSwapSellerHelp;
    expect(questions).toHaveLength(16);
    const list = screen.getByRole('navigation', { name: 'HeroDrop.sellerHelp.listTitle' });
    const links = within(list).getAllByRole('link');
    expect(links.map(a => a.getAttribute('href'))).toEqual(questions.map(q => `#${q.id}`));
    questions.forEach(q =>
      expect(screen.getByRole('heading', { level: 2, name: q.question })).toHaveAttribute(
        'id',
        q.id
      )
    );
  });

  it('turns the answer links into real links', () => {
    render(<SellerHelpPage />);
    const fees = screen.getByRole('region', { name: 'What does it cost to sell?' });
    expect(within(fees).getByRole('link', { name: 'Fees page' })).toBeInTheDocument();
    const away = screen.getByRole('region', { name: "Can I pause my shop while I'm away?" });
    expect(within(away).getByRole('link', { name: 'Profile settings' })).toHaveAttribute(
      'href',
      '/profile-settings'
    );
    const notSell = screen.getByRole('region', { name: "What can't I sell?" });
    expect(within(notSell).getByRole('link', { name: "What you can't sell" })).toHaveAttribute(
      'href',
      '/prohibited-items'
    );
  });

  it('answers a claim with the rules that are switched on (sealed item protection)', () => {
    const claims = () =>
      screen.getByRole('region', { name: 'What happens if a buyer opens a claim?' });
    const { unmount } = render(<SellerHelpPage />, {
      initialState: { capeswapSealed: { sealed: { on: false } } },
    });
    expect(claims()).toHaveTextContent('When tracking shows it is on its way');
    expect(claims()).not.toHaveTextContent('return label');
    unmount();

    render(<SellerHelpPage />, { initialState: { capeswapSealed: { sealed: { on: true } } } });
    expect(claims()).not.toHaveTextContent('When tracking shows it is on its way');
    [
      'also needs their unboxing video, except when the item never arrived.',
      'you add a prepaid return label within 2 days. You pay for the label.',
      'The buyer ships the item back within 5 days.',
      'When the return arrives, you have 2 days to check it.',
      "If it matches what you sent, or you don't answer, the buyer gets a full refund",
      'If CapeSwap decides for you, the order is marked received and you are paid.',
    ].forEach(words => expect(claims()).toHaveTextContent(words));
    expect(within(claims()).getByRole('link', { name: 'Returns and refunds' })).toBeInTheDocument();
  });

  it('describes the price help match that is switched on (seller reliability Build 5)', () => {
    const pricing = () => screen.getByRole('region', { name: 'How do I pick a price?' });
    const { unmount } = render(<SellerHelpPage />, {
      initialState: { capeswapSellerReliability: { switches: { saleRecords: false } } },
    });
    expect(pricing()).toHaveTextContent('the same answers under "What is this item?"');
    expect(pricing()).not.toHaveTextContent('the same item number');
    unmount();

    render(<SellerHelpPage />, {
      initialState: { capeswapSellerReliability: { switches: { saleRecords: true } } },
    });
    expect(pricing()).toHaveTextContent(
      'The same item means the same category, the same title and the same item number.'
    );
    expect(pricing()).toHaveTextContent('A listing with no item number shows no CapeSwap sales.');
    expect(pricing()).not.toHaveTextContent('What is this item?');
  });

  it('says when we reply', () => {
    render(<SellerHelpPage />);
    expect(screen.getByText('HeroDrop.sellerHelp.contactText')).toBeInTheDocument();
  });

  it('every link in the answers goes somewhere known, and no id repeats', () => {
    const { questions, links } = configCapeSwapSellerHelp;
    const ids = questions.map(q => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    questions.forEach(q =>
      allLines(q.answer).forEach(line =>
        splitLinks(line)
          .filter(part => part.target)
          .forEach(({ target }) => {
            const known =
              target === 'email' ||
              (target.startsWith('#') && ids.includes(target.slice(1))) ||
              !!links[target];
            expect({ question: q.id, target, known }).toEqual({
              question: q.id,
              target,
              known: true,
            });
          })
      )
    );
  });
});
