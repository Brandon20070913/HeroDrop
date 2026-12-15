import messages from '../translations/en.json';
import configMegaMenu from '../config/configMegaMenu';
import { isSiteLink } from './capeswapHomeSections';
import {
  buildMenu,
  categoryIdsOfLink,
  findMenuFor,
  linkOfItem,
  menuAddresses,
  menuKeys,
  menuLinkCount,
  menuProblems,
  photoSearchOf,
  warnAboutMenuProblems,
  pickPromo,
  withSearchParam,
} from './capeswapMegaMenu';
import {
  consoleBarLinks,
  consoleCategories,
  consoleListingFields,
} from './capeswapMegaMenu.consoleCopy';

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
      href: '/s?pub_categoryLevel1=comics&pub_gradingCompany=cgc,cbcs,psa,afa,other,beckett,sgc',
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

  it('shows every link of the menu, also when the marketplace has no listings', () => {
    // Fix #3 (2026-12-09) hid the links whose search found nothing, which emptied the menus.
    // buildMenu takes no count: every link with an address and words shows.
    configMegaMenu.menus.forEach(menu => {
      const built = buildMenu(menu, { intl, listingFields: consoleListingFields });
      menu.columns.forEach(column => {
        const shown = built.columns.find(c => c.key === column.id);
        const expected = Math.min(column.links.length, menu.maxLinksPerColumn || 8);
        expect([menu.id, column.id, shown?.links.length]).toEqual([menu.id, column.id, expected]);
      });
    });
  });
});

describe('the menus of the live shop bar (Console copy of 2026-12-11)', () => {
  const builtFor = barLink =>
    buildMenu(findMenuFor(barLink), { intl, listingFields: consoleListingFields });

  it('has 12 bar items, and each one opens a menu', () => {
    expect(consoleBarLinks.map(l => l.text)).toEqual([
      'New listings',
      'Deals',
      'Comics',
      'Action figures',
      'Statues',
      'Trading cards',
      'Vinyl figures',
      'LEGO sets',
      'Apparel',
      'Cosplay and props',
      'Bundles and lots',
      'Universes',
    ]);
    consoleBarLinks.forEach(barLink =>
      expect([barLink.text, !!findMenuFor(barLink)]).toEqual([barLink.text, true])
    );
  });

  it('never opens a menu with zero links', () => {
    const counts = consoleBarLinks.map(barLink => [barLink.text, menuLinkCount(builtFor(barLink))]);
    const empty = counts.filter(([, count]) => count === 0).map(([text]) => text);
    expect(empty).toEqual([]);
    // Each menu has at least two columns' worth of links (the Universes menu: its tiles too)
    counts.forEach(([text, count]) => expect([text, count >= 8]).toEqual([text, true]));
  });

  it('links only to category ids that exist in Console', () => {
    const known = new Set(consoleCategories.map(c => c.id));
    const unknown = configMegaMenu.menus.flatMap(menu =>
      menuAddresses(menu)
        .flatMap(categoryIdsOfLink)
        .filter(id => !known.has(id))
        .map(id => `${menu.id}: ${id}`)
    );
    expect(unknown).toEqual([]);
  });

  it('opens, for a category in the bar, the menu of that same category', () => {
    consoleBarLinks
      .filter(barLink => categoryIdsOfLink(barLink.href).length > 0)
      .forEach(barLink => {
        const menu = findMenuFor(barLink);
        expect([barLink.text, categoryIdsOfLink(menu.shopAllLink)]).toEqual([
          barLink.text,
          categoryIdsOfLink(barLink.href),
        ]);
      });
  });

  it('filters only by listing fields and options that exist in Console', () => {
    const fields = Object.fromEntries(
      consoleListingFields.map(f => [`pub_${f.key}`, new Set(f.enumOptions.map(o => o.option))])
    );
    const wrong = [];
    configMegaMenu.menus.forEach(menu =>
      menuAddresses(menu).forEach(href => {
        new URLSearchParams(href.split('?')[1] || '').forEach((value, name) => {
          if (!name.startsWith('pub_') || name === 'pub_categoryLevel1') {
            return;
          }
          const options = fields[name];
          const picked = value.replace(/^has_any:/, '').split(',');
          if (!options) {
            wrong.push(`${menu.id}: ${name} is not a listing field`);
          } else {
            picked
              .filter(option => !options.has(option))
              .forEach(option => wrong.push(`${menu.id}: ${name}=${option} is not an option`));
          }
        });
      })
    );
    expect(wrong).toEqual([]);
  });

  it('finds no problem to warn about', () => {
    expect(
      menuProblems({
        barLinks: consoleBarLinks,
        intl,
        listingFields: consoleListingFields,
        categories: consoleCategories,
      })
    ).toEqual([]);
  });

  it('warns, naming the bar item, about a menu with no links or a category Console lacks', () => {
    const settings = {
      enabled: true,
      menus: [
        { id: 'empty', barLink: { text: 'Empty' }, shopAllLink: '/s', columns: [] },
        {
          id: 'comics',
          barLink: { text: 'Comics' },
          shopAllLink: '/s?pub_categoryLevel1=comics',
          columns: [{ id: 'top', links: [{ id: 'a', link: '/s?pub_categoryLevel1=old-comics' }] }],
        },
      ],
    };
    const problems = menuProblems({
      barLinks: [{ text: 'Empty', href: '/s' }, { text: 'Comics', href: '/s?x' }],
      intl: intlWith({ 'HeroDrop.megaMenu.comics.top.a': 'A' }),
      listingFields: [],
      categories: consoleCategories,
      settings,
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/"Empty" has no links/);
    expect(problems[1]).toMatch(/"Comics" links to categories that are not in Console: old-comics/);

    // Without Console's categories (not loaded) only empty menus are reported
    expect(
      menuProblems({
        barLinks: [{ text: 'Comics', href: '/s?x' }],
        intl: intlWith({ 'HeroDrop.megaMenu.comics.top.a': 'A' }),
        listingFields: [],
        settings,
      })
    ).toEqual([]);
  });

  it('prints the warning in development only', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const env = process.env.NODE_ENV;
    const params = {
      barLinks: [{ text: 'Action figures', href: '/s?pub_categoryLevel1=action-figures' }],
      // No words for any link: the menu would open empty
      intl: intlWith({}),
      listingFields: consoleListingFields,
      categories: consoleCategories,
    };
    try {
      process.env.NODE_ENV = 'production';
      warnAboutMenuProblems(params);
      expect(warn).not.toHaveBeenCalled();

      process.env.NODE_ENV = 'development';
      warnAboutMenuProblems(params);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toMatch(/shop menu "Action figures" has no links/);
    } finally {
      process.env.NODE_ENV = env;
      warn.mockRestore();
    }
  });

  it('reads the category ids of an address', () => {
    expect(categoryIdsOfLink('/s?pub_categoryLevel1=comics&sort=createdAt')).toEqual(['comics']);
    expect(categoryIdsOfLink('/s?pub_categoryLevel1=comics,statues')).toEqual([
      'comics',
      'statues',
    ]);
    expect(categoryIdsOfLink('/s?pub_universe=dc')).toEqual([]);
    expect(categoryIdsOfLink(null)).toEqual([]);
  });
});

describe('pickPromo()', () => {
  it('shows the Premium card only while Premium is on', () => {
    const menu = menuById('newListings');
    // User friction Q8: the badge and picks shelf promo, until the members' email is sent
    expect(pickPromo(menu, { premium: true }).id).toEqual('promoPremium');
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
