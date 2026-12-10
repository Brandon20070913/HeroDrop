import messages from '../translations/en.json';
import configMegaMenu from '../config/configMegaMenu';
import { isSiteLink } from './capeswapHomeSections';
import {
  buildMenu,
  findMenuFor,
  linkOfItem,
  menuKeys,
  menuSearchLinks,
  photoSearchOf,
  pickPromo,
  withSearchParam,
} from './capeswapMegaMenu';

// An intl that knows the real words, like the site
const intlWith = words => ({
  messages: words,
  formatMessage: ({ id }) => words[id],
});
const intl = intlWith(messages);

const universeField = {
  key: 'universe',
  scope: 'public',
  schemaType: 'enum',
  filterConfig: { indexForSearch: true },
  enumOptions: [
    { option: 'marvel', label: 'Marvel' },
    { option: 'dc', label: 'DC' },
    { option: 'star-wars', label: 'Star Wars' },
  ],
};

const menuById = id => configMegaMenu.menus.find(m => m.id === id);

describe('findMenuFor()', () => {
  it('finds a menu by the bar link text, whatever the capitals', () => {
    expect(findMenuFor({ text: 'comics', href: '/p/other' }).id).toEqual('comics');
    expect(findMenuFor({ text: 'STATUES', href: '/x' }).id).toEqual('statues');
  });

  it('finds a menu by the bar link address', () => {
    expect(findMenuFor({ text: 'Big statues', href: '/s?pub_categoryLevel1=statues' }).id).toEqual(
      'statues'
    );
  });

  it('prefers the same text to the same address', () => {
    // New listings also opens /s
    expect(findMenuFor({ text: 'Universes', href: '/s' }).id).toEqual('universes');
    expect(findMenuFor({ text: 'Everything', href: '/s' }).id).toEqual('newListings');
  });

  it('leaves other links plain, and all of them while menus are off', () => {
    expect(findMenuFor({ text: 'About', href: '/p/about' })).toBeNull();
    expect(findMenuFor({ text: 'Comics' }, { ...configMegaMenu, enabled: false })).toBeNull();
  });

  it('has a menu for every item of the live bar (2026-12-07)', () => {
    const bar = [
      ['New listings', '/s'],
      ['Comics', '/s?pub_categoryLevel1=comics'],
      ['Action figures', '/s?pub_categoryLevel1=action-figures'],
      ['Statues', '/s?pub_categoryLevel1=statues'],
      ['Trading cards', '/s?pub_categoryLevel1=trading-cards'],
      ['Vinyl figures', '/s?pub_categoryLevel1=vinyl-figures'],
      ['LEGO sets', '/s?pub_categoryLevel1=lego-sets'],
      ['Apparel', '/s?pub_categoryLevel1=apparel'],
      ['Cosplay and props', '/s?pub_categoryLevel1=cosplay-props'],
      ['Bundles and lots', '/s?pub_categoryLevel1=bundles-lots'],
    ];
    bar.forEach(([text, href]) => expect(findMenuFor({ text, href })).not.toBeNull());
  });
});

describe('links', () => {
  it('keeps the address as written and adds or replaces one parameter', () => {
    expect(withSearchParam('/s?pub_box=opened,no-box', 'keywords', 'key issue')).toEqual(
      '/s?pub_box=opened,no-box&keywords=key%20issue'
    );
    expect(withSearchParam('/s?keywords=old&sort=createdAt', 'keywords', 'new')).toEqual(
      '/s?sort=createdAt&keywords=new'
    );
    expect(withSearchParam('/s', 'pub_universe', 'dc')).toEqual('/s?pub_universe=dc');
  });

  it('searches keywords in the menu category, or in the link given', () => {
    const comics = menuById('comics');
    expect(linkOfItem({ id: 'a', keywords: 'Absolute Batman' }, comics)).toEqual(
      '/s?pub_categoryLevel1=comics&keywords=Absolute%20Batman'
    );
    expect(
      linkOfItem(
        { id: 'b', link: '/s?pub_categoryLevel1=bundles-lots', keywords: 'comics' },
        comics
      )
    ).toEqual('/s?pub_categoryLevel1=bundles-lots&keywords=comics');
    expect(linkOfItem({ id: 'c', link: '/s?price=0,50' }, comics)).toEqual('/s?price=0,50');
    expect(linkOfItem({ id: 'd', link: 'https://example.com' }, comics)).toBeNull();
  });
});

describe('buildMenu()', () => {
  it('builds the columns, the "Shop all" link and the chips of Console universes only', () => {
    const built = buildMenu(menuById('comics'), { intl, listingFields: [universeField] });

    expect(built.shopAllLink).toEqual('/s?pub_categoryLevel1=comics');
    expect(built.shopAllText).toEqual('Shop all comics');
    expect(built.columns.map(c => c.title)).toEqual(['Top categories', 'Hot right now']);
    expect(built.columns[0].links[1]).toEqual({
      key: 'graded',
      text: 'Graded comics',
      href: '/s?pub_categoryLevel1=comics&pub_gradingCompany=cgc,cbcs,psa,afa,other',
    });
    // Image, Dark Horse and the others are not options of this field
    expect(built.chips).toEqual([
      { key: 'marvel', text: 'Marvel', href: '/s?pub_categoryLevel1=comics&pub_universe=marvel' },
      { key: 'dc', text: 'DC', href: '/s?pub_categoryLevel1=comics&pub_universe=dc' },
      {
        key: 'star-wars',
        text: 'Star Wars',
        href: '/s?pub_categoryLevel1=comics&pub_universe=star-wars',
      },
    ]);
    expect(built.tiles).toEqual([]);
  });

  it('leaves out links without words, and keeps at most 8 a column', () => {
    const menu = {
      id: 'test',
      shopAllLink: '/s',
      columns: [
        {
          id: 'col',
          links: Array.from({ length: 10 }, (_, i) => ({ id: `l${i}`, link: `/s?n=${i}` })),
        },
      ],
    };
    const keys = menuKeys('test');
    const words = Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => [keys.link('col', `l${i}`), `Link ${i}`])
    );
    delete words[keys.link('col', 'l0')];

    const built = buildMenu(menu, { intl: intlWith(words), listingFields: [] });
    expect(built.columns[0].links.map(l => l.key)).toEqual([
      'l1',
      'l2',
      'l3',
      'l4',
      'l5',
      'l6',
      'l7',
      'l8',
    ]);
    expect(built.columns[0].title).toBeNull();
    expect(built.chips).toEqual([]);
  });

  it('gives the Universes menu the home page tiles, then All universes', () => {
    const built = buildMenu(menuById('universes'), { intl, listingFields: [universeField] });
    expect(built.layout).toEqual('universes');
    expect(built.tiles.map(t => [t.label, t.href])).toEqual([
      ['Marvel', '/s?pub_universe=marvel'],
      ['DC', '/s?pub_universe=dc'],
      ['Star Wars', '/s?pub_universe=star-wars'],
      ['All universes', '/s'],
    ]);
    expect(built.chips).toEqual([]);
  });

  it('leaves out links, chips and tiles known to find nothing, and empty columns (fix #3)', () => {
    const empty = new Set([
      '/s?pub_categoryLevel1=comics&pub_gradingCompany=cgc,cbcs,psa,afa,other',
      '/s?pub_categoryLevel1=comics&pub_universe=dc',
      '/s?pub_universe=marvel',
    ]);
    const findsNothing = href => empty.has(href);
    const comics = buildMenu(menuById('comics'), {
      intl,
      listingFields: [universeField],
      findsNothing,
    });
    const links = comics.columns.flatMap(c => c.links.map(l => l.href));
    expect(links).not.toContain('/s?pub_categoryLevel1=comics&pub_gradingCompany=cgc,cbcs,psa,afa,other');
    expect(links.length).toBeGreaterThan(3);
    expect(comics.chips.map(c => c.key)).toEqual(['marvel', 'star-wars']);
    expect(comics.shopAllLink).toEqual('/s?pub_categoryLevel1=comics');

    const universes = buildMenu(menuById('universes'), {
      intl,
      listingFields: [universeField],
      findsNothing,
    });
    expect(universes.tiles.map(t => t.key)).toEqual(['dc', 'star-wars', 'all']);

    // A column whose links all find nothing goes too
    const allEmpty = buildMenu(menuById('comics'), {
      intl,
      listingFields: [universeField],
      findsNothing: () => true,
    });
    expect(allEmpty.columns).toEqual([]);
    expect(allEmpty.chips).toEqual([]);
  });

  it('lists every search link of a built menu for counting, but not Shop all or ALL', () => {
    const built = buildMenu(menuById('universes'), { intl, listingFields: [universeField] });
    const links = menuSearchLinks(built);
    // Its column links, then its tiles; not the ALL tile (/s)
    expect(links.slice(-3)).toEqual([
      '/s?pub_universe=marvel',
      '/s?pub_universe=dc',
      '/s?pub_universe=star-wars',
    ]);
    expect(links).toContain('/s?pub_universe=dc&keywords=Justice%20League');
    expect(links).not.toContain('/s');
    const comics = buildMenu(menuById('comics'), { intl, listingFields: [universeField] });
    expect(menuSearchLinks(comics)).toContain('/s?pub_categoryLevel1=comics&pub_universe=dc');
  });
});

describe('pickPromo()', () => {
  it('shows the Premium card only while Premium is on', () => {
    const menu = menuById('newListings');
    expect(pickPromo(menu, { premium: true }).id).toEqual('promo');
    expect(pickPromo(menu, { premium: false }).id).toEqual('promoFresh');
    expect(pickPromo({ promo: { id: 'p', needs: 'premium' } }, {})).toBeNull();
  });
});

describe('photoSearchOf()', () => {
  it('keeps the listing fields and keywords of the "Shop all" address', () => {
    expect(photoSearchOf({ shopAllLink: '/s?pub_categoryLevel1=comics&sort=createdAt' })).toEqual({
      pub_categoryLevel1: 'comics',
    });
    expect(
      photoSearchOf({ shopAllLink: '/s?price=0,50&keywords=key%20issue&pub_box=a,b' })
    ).toEqual({
      keywords: 'key issue',
      pub_box: 'a,b',
    });
    expect(photoSearchOf({ shopAllLink: '/s' })).toEqual({});
  });
});

describe('configMegaMenu.js', () => {
  it('has words for every heading, link and promo, and a site address for every link', () => {
    const missing = [];
    configMegaMenu.menus.forEach(menu => {
      const keys = menuKeys(menu.id);
      [keys.shopAll].forEach(id => !messages[id] && missing.push(id));
      expect(isSiteLink(menu.shopAllLink)).toBe(true);

      const ids = new Set();
      menu.columns.forEach(column => {
        expect(column.links.length).toBeLessThanOrEqual(menu.maxLinksPerColumn || 8);
        if (!messages[keys.column(column.id)]) missing.push(keys.column(column.id));
        column.links.forEach(item => {
          expect(ids.has(`${column.id}.${item.id}`)).toBe(false);
          ids.add(`${column.id}.${item.id}`);
          expect(linkOfItem(item, menu)).toMatch(/^\/s\?/);
          const id = keys.link(column.id, item.id);
          if (!messages[id]) missing.push(id);
        });
      });

      [menu.promo, menu.promoWhenOff].filter(Boolean).forEach(promo => {
        ['title', 'text', 'button'].forEach(part => {
          const id = keys.promo(promo.id, part);
          if (!messages[id]) missing.push(id);
        });
        expect(promo.buttonLink === 'premium' || isSiteLink(promo.buttonLink)).toBe(true);
      });
    });
    expect(missing).toEqual([]);
  });

  it('gives a "has_any:" filter one option only (the search page turns more into "has all")', () => {
    configMegaMenu.menus.forEach(menu =>
      menu.columns.forEach(column =>
        column.links.forEach(item => {
          const query = (linkOfItem(item, menu) || '').split('?')[1] || '';
          new URLSearchParams(query).forEach(value => {
            if (value.startsWith('has_any:')) {
              expect(value.slice('has_any:'.length).split(',')).toHaveLength(1);
            }
          });
        })
      )
    );
  });
});
