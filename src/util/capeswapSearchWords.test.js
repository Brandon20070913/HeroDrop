import { typoDistance, widenKeywords } from './capeswapSearchWords';

const universes = ['Marvel', 'DC', 'Star Wars', 'Harry Potter'];
const widen = words => widenKeywords(words, { extraNames: universes });

describe('widenKeywords (fix #17)', () => {
  it('adds the full name of a nickname, also for phrases', () => {
    expect(widen('Spidey')).toEqual('Spidey spider-man');
    expect(widen('baby yoda figure')).toEqual('baby yoda figure grogu');
    expect(widen('Bats statue')).toEqual('Bats statue batman');
    expect(widen('Mando helmet')).toEqual('Mando helmet mandalorian');
    expect(widen('hogwarts')).toEqual('hogwarts harry potter');
    expect(widen('cap shield')).toEqual('cap shield captain america');
  });

  it('adds the right word for a small typo of a known name', () => {
    expect(widen('marvl')).toEqual('marvl marvel');
    expect(widen('wolverene')).toEqual('wolverene wolverine');
    expect(widen('mandalorain')).toEqual('mandalorain mandalorian');
    expect(widen('legos')).toEqual('legos lego');
    expect(widen('Batmn figure')).toEqual('Batmn figure batman');
  });

  it('leaves alone right words, short words, numbers and unknown words', () => {
    expect(widen('batman')).toEqual('batman');
    expect(widen('doom')).toEqual('doom');
    expect(widen('logo')).toEqual('logo');
    expect(widen('dc 76131')).toEqual('dc 76131');
    expect(widen('xyz')).toEqual('xyz');
    expect(widen('   ')).toEqual('   ');
    expect(widenKeywords(undefined)).toBeUndefined();
  });

  it('never repeats a word already searched', () => {
    expect(widen('spidey spider-man')).toEqual('spidey spider-man spiderman');
    expect(widen('spiderman spider-man')).toEqual('spiderman spider-man');
  });

  // User friction #7
  it('joins a name written apart or with a hyphen', () => {
    expect(widen('Spider Man figure').split(' ')).toEqual(
      expect.arrayContaining(['spiderman', 'spider-man'])
    );
    expect(widen('spider-man')).toEqual('spider-man spiderman');
    expect(widen('X Men')).toEqual('X Men xmen x-men');
    expect(widen('bat man')).toEqual('bat man batman');
    expect(widen('Iron Man')).toEqual('Iron Man ironman');
    expect(widen('Star Wars')).toEqual('Star Wars starwars');
    // Words that make no known name stay apart
    expect(widen('red figure')).toEqual('red figure');
    expect(widen('amazing 300')).toEqual('amazing 300');
  });
});

describe('typoDistance', () => {
  it('counts changed, missing, extra and swapped letters', () => {
    expect(typoDistance('marvel', 'marvel')).toBe(0);
    expect(typoDistance('marvl', 'marvel')).toBe(1);
    expect(typoDistance('mravel', 'marvel')).toBe(1);
    expect(typoDistance('marbel', 'marvel')).toBe(1);
    expect(typoDistance('mrvl', 'marvel')).toBe(2);
    expect(typoDistance('abc', 'marvel', 2)).toBe(3);
  });
});
