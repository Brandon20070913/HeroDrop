import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import configRepairPartners from '../../config/configRepairPartners';
import { ListingRepairLink, RepairLink } from '../../components/CapeSwapFirsts/RepairLink';
import { RepairPageComponent } from './RepairPage';

const { screen, within } = testingLibrary;

const partners = [
  {
    id: 'hero-fix',
    name: 'Hero Fix Studio',
    fixes: 'Statues, busts and resin figures',
    area: 'Portland, OR',
    mailIn: true,
    startingPriceCents: 4500,
    photo: '/static/repair/hero-fix.jpg',
    contact: 'https://herofix.example.com/quote',
  },
  {
    id: 'comic-care',
    name: 'Comic Care',
    fixes: 'Comic restoration',
    mailIn: true,
    contact: 'mailto:care@example.com',
  },
];

describe('Repair Desk (20): the page', () => {
  it('says partners are independent, and shows each partner card', async () => {
    render(<RepairPageComponent partners={partners} staticContext={{}} />, { messages });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fix it instead' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Repair partners are independent businesses. Ask for a quote before sending anything.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/not a replacement for a refund/)).toBeInTheDocument();

    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByRole('heading', { name: 'Hero Fix Studio' })).toBeInTheDocument();
    expect(first).toHaveTextContent('Statues, busts and resin figures');
    expect(first).toHaveTextContent('Portland, OR · mail-in too');
    expect(first).toHaveTextContent('From $45');
    const quote = within(first).getByRole('link', { name: 'Ask Hero Fix Studio for a quote' });
    expect(quote).toHaveAttribute('href', 'https://herofix.example.com/quote');
    expect(quote).toHaveAttribute('rel', 'noopener noreferrer');
    expect(second).toHaveTextContent('Mail-in');
    expect(
      within(second).getByRole('link', { name: 'Ask Comic Care for a quote' })
    ).toHaveAttribute('href', 'mailto:care@example.com');
  });

  it('with no partners yet: "coming soon" and the email to join', async () => {
    render(<RepairPageComponent partners={[]} staticContext={{}} />, { messages });
    const email = await screen.findByRole('link', { name: 'partners@capeswap.com' });
    expect(email).toHaveAttribute('href', 'mailto:partners@capeswap.com');
    expect(email.closest('p')).toHaveTextContent(
      'Repair partners are coming soon. Do you fix statues or figures? Email partners@capeswap.com.'
    );
  });

  it('is "not found" while switched off', async () => {
    render(<RepairPageComponent partners={partners} staticContext={{}} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { repairDesk: false } } },
    });
    expect(await screen.findByText("Sorry, we couldn't find that page.")).toBeInTheDocument();
    expect(screen.queryByText('Hero Fix Studio')).toBeNull();
  });
});

describe('Repair Desk (20): the links', () => {
  const listing = publicData => ({ attributes: { publicData }, images: [] });
  // The links show only once a partner is listed (user friction 50)
  const listed = configRepairPartners.partners;
  beforeEach(() => {
    configRepairPartners.partners = partners;
  });
  afterEach(() => {
    configRepairPartners.partners = listed;
  });

  it('on the claim form, with the note that the claim and refund stay the same', () => {
    render(<RepairLink withRefundNote />, { messages });
    expect(
      screen.getByRole('link', { name: 'Something broke later? Fix it instead' })
    ).toHaveAttribute('href', '/repair');
    expect(
      screen.getByText("A repair is an extra option. It doesn't change your claim or refund.")
    ).toBeInTheDocument();
  });

  it('on a listing below Like new, not on a Like new one, and not while switched off', () => {
    const below = render(<ListingRepairLink listing={listing({ condition: 'good' })} />, {
      messages,
    });
    expect(below.container).toHaveTextContent('Something broke later? Fix it instead');
    const likeNew = render(<ListingRepairLink listing={listing({ condition: 'like-new' })} />, {
      messages,
    });
    expect(likeNew.container).toBeEmptyDOMElement();
    const off = render(<ListingRepairLink listing={listing({ condition: 'good' })} />, {
      messages,
      initialState: { capeswapFirsts: { switches: { repairDesk: false } } },
    });
    expect(off.container).toBeEmptyDOMElement();
  });

  // User friction 50: the page would only say "Repair partners are coming soon"
  it('shows nowhere while no partner is listed, or none has what the page needs', () => {
    configRepairPartners.partners = [];
    const claim = render(<RepairLink withRefundNote />, { messages });
    expect(claim.container).toBeEmptyDOMElement();
    const item = render(<ListingRepairLink listing={listing({ condition: 'good' })} />, {
      messages,
    });
    expect(item.container).toBeEmptyDOMElement();

    // A partner without a contact link is left off the page, so it doesn't count
    configRepairPartners.partners = [{ name: 'No contact', fixes: 'Figures' }];
    const incomplete = render(<RepairLink />, { messages });
    expect(incomplete.container).toBeEmptyDOMElement();
  });
});
