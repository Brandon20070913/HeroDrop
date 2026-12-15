import realSettings from '../config/configHeroDrop';
import { createUser } from './testData';
import {
  BADGE_DRAWINGS,
  DEFAULT_BADGE_DRAWING,
  getBadgeDrawing,
  isTrustedSeller,
} from './heroDropBadges';
import { OLD_TRUST_LOOK, withTrustSwitches } from './testHelpers';

// These tests check the look before Stage 3 (Trusted Seller badge, stars), which the trust
// switches can bring back
withTrustSwitches(OLD_TRUST_LOOK);

const userWithProfile = profile =>
  createUser('seller', { profile: { displayName: 'seller', abbreviatedName: 'S', ...profile } });

describe('isTrustedSeller(): who gets the Trusted Seller badge', () => {
  it('is a user the owner marked "trusted-seller" in their metadata', () => {
    expect(isTrustedSeller(userWithProfile({ metadata: { sellerStatus: 'trusted-seller' } }))).toBe(
      true
    );
  });

  it('is not a new seller, or a user with no status', () => {
    expect(isTrustedSeller(userWithProfile({ metadata: { sellerStatus: 'new-seller' } }))).toBe(
      false
    );
    expect(isTrustedSeller(userWithProfile({ metadata: {} }))).toBe(false);
    expect(isTrustedSeller(userWithProfile({}))).toBe(false);
    expect(isTrustedSeller(null)).toBe(false);
    expect(isTrustedSeller(undefined)).toBe(false);
  });

  it('does not take the word of anything a user can write themselves', () => {
    const status = { sellerStatus: 'trusted-seller' };
    expect(isTrustedSeller(userWithProfile({ publicData: status }))).toBe(false);
    expect(isTrustedSeller(userWithProfile({ protectedData: status }))).toBe(false);
    expect(isTrustedSeller(userWithProfile({ privateData: status }))).toBe(false);
  });

  it('is never a banned or deleted user', () => {
    const profile = { displayName: 'seller', metadata: { sellerStatus: 'trusted-seller' } };
    expect(isTrustedSeller(createUser('seller', { banned: true, profile }))).toBe(false);
    expect(isTrustedSeller(createUser('seller', { deleted: true, profile }))).toBe(false);
  });
});

describe('getBadgeDrawing(): which of the six drawings a badge shows', () => {
  const table = { cape: 'cape', 'style-a': 'jet', 'style-b': 'ninja', broken: 'unicorn' };
  const withStyle = badgeStyle => userWithProfile({ publicData: { badgeStyle } });

  it('follows the table', () => {
    expect(getBadgeDrawing(withStyle('style-a'), table)).toBe('jet');
    expect(getBadgeDrawing(withStyle('style-b'), table)).toBe('ninja');
  });

  it('is the cape for an empty or unknown style, and for a table entry that is not a drawing', () => {
    [undefined, null, '', 'no-such-style', 'broken', 7, 'toString', 'constructor'].forEach(
      style => {
        expect(getBadgeDrawing(withStyle(style), table)).toBe(DEFAULT_BADGE_DRAWING);
      }
    );
    expect(getBadgeDrawing(userWithProfile({}), table)).toBe('cape');
    expect(getBadgeDrawing(null, table)).toBe('cape');
    expect(getBadgeDrawing(withStyle('style-a'), null)).toBe('cape');
  });

  it('the real table in configHeroDrop.js only names drawings that exist', () => {
    const entries = Object.entries(realSettings.badgeDrawings);
    expect(entries.length).toBeGreaterThan(0);
    entries.forEach(([, drawing]) => expect(BADGE_DRAWINGS).toContain(drawing));
    // Each drawing can be picked by its own name
    BADGE_DRAWINGS.forEach(name => expect(getBadgeDrawing(withStyle(name))).toBe(name));
  });

  it('the six styles are Cape, Jet, Ace, Bot, Spark and Ninja, in that order, Cape first', () => {
    expect(BADGE_DRAWINGS).toEqual(['cape', 'jet', 'ace', 'bot', 'spark', 'ninja']);
    expect(DEFAULT_BADGE_DRAWING).toBe('cape');
    expect(Object.keys(realSettings.badgeDrawings).sort()).toEqual([...BADGE_DRAWINGS].sort());
  });

  it('a member who saved an old style shows Cape until they pick one, and keeps what they saved', () => {
    const oldStyles = [
      'iron-man',
      'spider-man',
      'superman',
      'batman',
      'hulk',
      'captain-america',
      'thor',
      'black-panther',
    ];
    oldStyles.forEach(style => {
      const user = withStyle(style);
      expect(getBadgeDrawing(user)).toBe('cape');
      expect(user.attributes.profile.publicData.badgeStyle).toBe(style);
    });
  });
});
