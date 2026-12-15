import { shopBarName } from './capeswapShopBarNames';

describe('shopBarName', () => {
  const settings = {
    menus: [
      { id: 'comics', barLink: { text: 'Comics' } },
      { id: 'deals', barLink: { text: 'Deals' } },
    ],
  };
  const messages = {
    'HeroDrop.megaMenu.comics.barName': 'Comics (de)',
  };
  const intl = { messages, formatMessage: ({ id }) => messages[id] };

  it('shows the Console name in English', () => {
    expect(shopBarName({ text: 'Comics' }, { intl, language: null, settings })).toBe('Comics');
  });

  it("shows the menu's translated name in a picked language", () => {
    expect(shopBarName({ text: 'comics ' }, { intl, language: 'de', settings })).toBe(
      'Comics (de)'
    );
  });

  it('keeps a name Brandon changed in Console', () => {
    expect(shopBarName({ text: 'Comic books' }, { intl, language: 'de', settings })).toBe(
      'Comic books'
    );
  });

  it('keeps the Console name when there is no translation', () => {
    expect(shopBarName({ text: 'Deals' }, { intl, language: 'de', settings })).toBe('Deals');
  });
});
