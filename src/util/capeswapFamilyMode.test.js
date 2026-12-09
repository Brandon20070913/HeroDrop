import {
  FAMILY_MODE_CLASS,
  FAMILY_MODE_STORAGE_KEY,
  accountFamilyMode,
  applyFamilyModeClass,
  familyModeAttributes,
  isHiddenByFamilyMode,
  readStoredFamilyMode,
  storeFamilyMode,
  withoutFamilyHidden,
} from './capeswapFamilyMode';
import reducer, {
  changeFamilyMode,
  loadFamilyMode,
  setFirstsSwitches,
} from '../ducks/capeswapFirsts.duck';
import { createFakeDispatch } from './testHelpers';

const listing = (publicData = {}, metadata = {}) => ({
  id: { uuid: 'l1' },
  attributes: { publicData, metadata },
});

describe('Family Mode (10): which listings it hides', () => {
  it('hides what the seller called mature, and what the team has or agreed on', () => {
    expect(isHiddenByFamilyMode(listing({ mature: true }))).toBe(true);
    expect(isHiddenByFamilyMode(listing({ mature: false }, { matureFlag: 'pending' }))).toBe(true);
    expect(isHiddenByFamilyMode(listing({}, { matureFlag: 'confirmed' }))).toBe(true);
    expect(isHiddenByFamilyMode(listing({ mature: false }, { matureFlag: 'cleared' }))).toBe(false);
    expect(isHiddenByFamilyMode(listing({ mature: 'yes' }))).toBe(false);
    expect(isHiddenByFamilyMode(null)).toBe(false);
  });

  it('leaves them out of lists only while it is on', () => {
    const all = [listing({ mature: true }), listing({ mature: false })];
    expect(withoutFamilyHidden(all, false)).toBe(all);
    expect(withoutFamilyHidden(all, true)).toEqual([all[1]]);
    expect(familyModeAttributes(all[0], true)).toEqual({ 'data-capeswap-mature': 'true' });
    expect(familyModeAttributes(all[0], false)).toEqual({});
    expect(familyModeAttributes(all[1], true)).toEqual({});
  });
});

describe('Family Mode (10): remembering the choice', () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove(FAMILY_MODE_CLASS);
    jest.restoreAllMocks();
  });

  it('keeps it in this browser and on <html>', () => {
    expect(readStoredFamilyMode()).toBe(false);
    storeFamilyMode(true);
    expect(window.localStorage.getItem(FAMILY_MODE_STORAGE_KEY)).toBe('on');
    expect(readStoredFamilyMode()).toBe(true);
    storeFamilyMode(false);
    expect(window.localStorage.getItem(FAMILY_MODE_STORAGE_KEY)).toBe(null);
    applyFamilyModeClass(true);
    expect(document.documentElement.classList.contains(FAMILY_MODE_CLASS)).toBe(true);
    applyFamilyModeClass(false);
    expect(document.documentElement.classList.contains(FAMILY_MODE_CLASS)).toBe(false);
  });

  it('never breaks in a browser that keeps nothing', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readStoredFamilyMode()).toBe(false);
    expect(() => storeFamilyMode(true)).not.toThrow();
  });

  it("reads a member's account first, then this browser", () => {
    const member = on => ({
      id: { uuid: 'u1' },
      attributes: { profile: { privateData: on === undefined ? {} : { familyMode: on } } },
    });
    expect(accountFamilyMode(member(true))).toBe(true);
    expect(accountFamilyMode(member(false))).toBe(false);
    expect(accountFamilyMode(member())).toBe(null);

    storeFamilyMode(true);
    const state = { capeswapFirsts: { switches: null } };
    const dispatch = createFakeDispatch(() => state, null);
    dispatch(loadFamilyMode(member(false)));
    expect(dispatch).toHaveBeenCalledWith({
      type: 'app/capeswapFirsts/SET_FAMILY_MODE',
      payload: false,
    });
    expect(readStoredFamilyMode()).toBe(false);

    storeFamilyMode(true);
    dispatch(loadFamilyMode(null));
    expect(dispatch).toHaveBeenLastCalledWith({
      type: 'app/capeswapFirsts/SET_FAMILY_MODE',
      payload: true,
    });
    expect(document.documentElement.classList.contains(FAMILY_MODE_CLASS)).toBe(true);
  });

  it('stays off and takes the class away while the feature is off', () => {
    storeFamilyMode(true);
    document.documentElement.classList.add(FAMILY_MODE_CLASS);
    const state = { capeswapFirsts: { switches: { familyMode: false } } };
    const dispatch = createFakeDispatch(() => state, null);
    dispatch(loadFamilyMode(null));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(document.documentElement.classList.contains(FAMILY_MODE_CLASS)).toBe(false);
  });

  it("saves a change in a signed-in member's account too", async () => {
    const sdk = { currentUser: { updateProfile: jest.fn(() => Promise.resolve({})) } };
    const signedIn = { user: { currentUser: { id: { uuid: 'u1' } } } };
    await createFakeDispatch(() => signedIn, sdk)(changeFamilyMode(true));
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledWith({
      privateData: { familyMode: true },
    });
    expect(readStoredFamilyMode()).toBe(true);

    const visitor = { user: { currentUser: null } };
    await createFakeDispatch(() => visitor, sdk)(changeFamilyMode(false));
    expect(sdk.currentUser.updateProfile).toHaveBeenCalledTimes(1);
    expect(readStoredFamilyMode()).toBe(false);

    // A failed save in the account still keeps the choice in this browser
    const failing = { currentUser: { updateProfile: jest.fn(() => Promise.reject(new Error())) } };
    await expect(
      createFakeDispatch(() => signedIn, failing)(changeFamilyMode(true))
    ).resolves.toBeUndefined();
    expect(readStoredFamilyMode()).toBe(true);
  });

  it('keeps the choice when the store is emptied on sign-out', () => {
    let state = reducer(undefined, { type: 'app/capeswapFirsts/SET_FAMILY_MODE', payload: true });
    expect(state.familyMode).toBe(true);
    state = reducer(undefined, { type: '@@INIT' });
    expect(state.familyMode).toBe(true);
    reducer(state, setFirstsSwitches(null));
    reducer(undefined, { type: 'app/capeswapFirsts/SET_FAMILY_MODE', payload: false });
  });
});
