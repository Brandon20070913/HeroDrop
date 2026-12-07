import {
  TAB_COLLECTION,
  TAB_FOR_SALE,
  TAB_REVIEWS,
  TAB_WISHLIST,
  profileView,
  showsValuesToVisitors,
  tabFromSearch,
} from './capeswapProfileView';

const userWith = publicData => ({ attributes: { profile: { publicData } } });

describe('profileView: who sees what', () => {
  it('the owner sees everything', () => {
    const view = profileView({ isOwner: true, user: userWith({}) });
    expect(view).toEqual({
      isOwner: true,
      showEditShop: true,
      showShareProfile: true,
      showShareCollection: true,
      showBadgeCard: true,
      showValueCards: true,
      canSeeItemValues: true,
      canSeePaidPrice: true,
      canEditCollection: true,
      tabs: [TAB_FOR_SALE, TAB_COLLECTION, TAB_WISHLIST, TAB_REVIEWS],
    });
  });

  it('a visitor (signed in or not) sees the shop, Share profile and three tabs, no values', () => {
    const view = profileView({ isOwner: false, user: userWith({}) });
    expect(view).toEqual({
      isOwner: false,
      showEditShop: false,
      showShareProfile: true,
      showShareCollection: false,
      showBadgeCard: false,
      showValueCards: false,
      canSeeItemValues: false,
      canSeePaidPrice: false,
      canEditCollection: false,
      tabs: [TAB_FOR_SALE, TAB_COLLECTION, TAB_REVIEWS],
    });
  });

  it('a visitor sees item values only when the owner switched them on, never what was paid', () => {
    const view = profileView({
      isOwner: false,
      user: userWith({ showCollectionValues: true }),
    });
    expect(view.canSeeItemValues).toBe(true);
    expect(view.canSeePaidPrice).toBe(false);
    expect(view.showValueCards).toBe(false);
  });

  it('values are off unless the switch is exactly on', () => {
    expect(showsValuesToVisitors(userWith({}))).toBe(false);
    expect(showsValuesToVisitors(userWith({ showCollectionValues: 'true' }))).toBe(false);
    expect(showsValuesToVisitors(null)).toBe(false);
  });
});

describe('tabFromSearch', () => {
  const visitorTabs = [TAB_FOR_SALE, TAB_COLLECTION, TAB_REVIEWS];

  it('opens the tab named in the address', () => {
    expect(tabFromSearch('?tab=collection', visitorTabs)).toBe(TAB_COLLECTION);
    expect(tabFromSearch('?tab=reviews', visitorTabs)).toBe(TAB_REVIEWS);
  });

  it('falls back to For sale for a tab this viewer cannot see', () => {
    expect(tabFromSearch('?tab=wishlist', visitorTabs)).toBe(TAB_FOR_SALE);
    expect(tabFromSearch('', visitorTabs)).toBe(TAB_FOR_SALE);
    expect(tabFromSearch(undefined, visitorTabs)).toBe(TAB_FOR_SALE);
  });
});
