import { US_STATES, usStateCodeOf, usStateMissing, usesUsStates } from './capeswapUsStates';
import { US_REGIONS } from './capeswapShipsFrom';

// CapeSwap: the one list of US states every address form picks from

describe('the list of US states', () => {
  it('lists the 50 states, DC and Puerto Rico, once each, and cannot be changed by a page', () => {
    expect(US_STATES).toHaveLength(52);
    expect(new Set(US_STATES.map(s => s.code)).size).toBe(52);
    expect(US_STATES.find(s => s.code === 'CA')).toEqual({ code: 'CA', name: 'California' });
    expect(Object.isFrozen(US_STATES)).toBe(true);
    expect(Object.isFrozen(US_STATES[0])).toBe(true);
  });

  it('is the same object "Ships from" uses', () => {
    expect(US_REGIONS).toBe(US_STATES);
  });
});

describe('the code of a state', () => {
  it.each(['CA', 'ca', 'California', 'california', 'CALIFORNIA', '  California  ', ' ca '])(
    'is CA for "%s"',
    value => {
      expect(usStateCodeOf(value)).toBe('CA');
    }
  );

  it('reads names of more than one word, with extra spaces or dots', () => {
    expect(usStateCodeOf('new   york')).toBe('NY');
    expect(usStateCodeOf('N.Y.')).toBe('NY');
    expect(usStateCodeOf('District of Columbia')).toBe('DC');
    expect(usStateCodeOf('D.C.')).toBe('DC');
    expect(usStateCodeOf('Puerto Rico')).toBe('PR');
  });

  it('is null for anything else', () => {
    expect(usStateCodeOf('Calif')).toBe(null);
    expect(usStateCodeOf('Ontario')).toBe(null);
    expect(usStateCodeOf('XX')).toBe(null);
    expect(usStateCodeOf('')).toBe(null);
    expect(usStateCodeOf('   ')).toBe(null);
    expect(usStateCodeOf(null)).toBe(null);
    expect(usStateCodeOf(undefined)).toBe(null);
    expect(usStateCodeOf(6)).toBe(null);
    // Not a property of a plain object either
    expect(usStateCodeOf('constructor')).toBe(null);
  });
});

describe('which addresses need a state from the list', () => {
  it('is a US address, or one with no country picked yet', () => {
    expect(usesUsStates('US')).toBe(true);
    expect(usesUsStates('')).toBe(true);
    expect(usesUsStates(undefined)).toBe(true);
    expect(usesUsStates('CA')).toBe(false);
    expect(usesUsStates('GB')).toBe(false);
  });

  it('finds a missing state only on a US address', () => {
    expect(usStateMissing({ country: 'US', state: '' })).toBe(true);
    expect(usStateMissing({ country: 'US' })).toBe(true);
    expect(usStateMissing({ country: 'US', state: 'Calif' })).toBe(true);
    expect(usStateMissing({ country: 'US', state: 'CA' })).toBe(false);
    expect(usStateMissing({ country: 'US', state: 'california' })).toBe(false);
    expect(usStateMissing({ country: 'CA', state: '' })).toBe(false);
    expect(usStateMissing(null)).toBe(false);
  });
});
