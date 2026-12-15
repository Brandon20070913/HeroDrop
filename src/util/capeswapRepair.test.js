import { cleanPartners, hasRepairPartners, showsRepairLink } from './capeswapRepair';
import configRepairPartners from '../config/configRepairPartners';

describe('Repair Desk (20): partners from the config file', () => {
  it('keeps partners with a name, what they fix and a contact link', () => {
    const partners = cleanPartners([
      {
        id: 'hero-fix',
        name: ' Hero Fix Studio ',
        fixes: 'Statues and busts',
        area: 'Portland, OR',
        mailIn: true,
        startingPriceCents: 4500,
        photo: '/static/repair/hero-fix.jpg',
        contact: 'https://herofix.example.com/quote',
      },
      { name: 'No contact', fixes: 'Figures' },
      { name: 'Bad link', fixes: 'Figures', contact: 'javascript:alert(1)' },
      { name: 'By email', fixes: 'Comics', contact: 'mailto:fix@example.com', photo: 'http://x' },
    ]);
    expect(partners).toEqual([
      {
        id: 'hero-fix',
        name: 'Hero Fix Studio',
        fixes: 'Statues and busts',
        area: 'Portland, OR',
        mailIn: true,
        startingPriceCents: 4500,
        photo: '/static/repair/hero-fix.jpg',
        contact: 'https://herofix.example.com/quote',
      },
      {
        id: 'partner-4',
        name: 'By email',
        fixes: 'Comics',
        area: '',
        mailIn: false,
        startingPriceCents: null,
        photo: null,
        contact: 'mailto:fix@example.com',
      },
    ]);
    expect(cleanPartners(undefined)).toEqual([]);
  });
});

describe('Repair Desk (20): links only once a partner is listed (user friction 50)', () => {
  it('false for an empty list or partners the page would leave off', () => {
    expect(hasRepairPartners([])).toBe(false);
    expect(hasRepairPartners(undefined)).toBe(configRepairPartners.partners.length > 0);
    expect(hasRepairPartners([{ name: 'No contact', fixes: 'Figures' }])).toBe(false);
  });

  it('true once one partner has a name, what they fix and a contact link', () => {
    expect(
      hasRepairPartners([
        { name: 'Comic Care', fixes: 'Comic restoration', contact: 'mailto:care@example.com' },
      ])
    ).toBe(true);
  });
});

describe('Repair Desk (20): which listings link to it', () => {
  const listing = publicData => ({ attributes: { publicData }, images: [{}, {}] });

  it('box flaws, or a condition below Like new', () => {
    expect(showsRepairLink(listing({ condition: 'good' }))).toBe(true);
    expect(
      showsRepairLink(
        listing({
          condition: 'like-new',
          boxFlaws: [{ face: 'front', type: 'dent', x: 0.4, y: 0.5, imageIndex: 0, note: '' }],
        })
      )
    ).toBe(true);
  });

  it('not for box flaws saved on a comic, which has no box (Extra 1)', () => {
    const boxFlaws = [{ face: 'front', type: 'dent', x: 0.4, y: 0.5, imageIndex: 0, note: '' }];
    expect(
      showsRepairLink(listing({ condition: 'like-new', categoryLevel1: 'comics', boxFlaws }))
    ).toBe(false);
    expect(showsRepairLink(listing({ condition: 'good', categoryLevel1: 'comics' }))).toBe(true);
  });

  it('not for Like new or better without flaws, graded items, or no condition', () => {
    ['new-sealed', 'like-new', 'graded'].forEach(condition =>
      expect(showsRepairLink(listing({ condition }))).toBe(false)
    );
    expect(showsRepairLink(listing({}))).toBe(false);
  });
});
