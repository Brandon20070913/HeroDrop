import configFeatures22 from '../config/configFeatures22';
import {
  cleanFactTags,
  cleanKeyIssueNote,
  factTagsOf,
  hasAnyFactTag,
  keyIssueNoteOf,
  olderFieldsFor,
  withoutFactTagChoices,
} from './capeswapFactTagsCore';

const ALL = configFeatures22.factTags;

describe('Collector fact tags (22 features, 21): the rules', () => {
  it('keeps only real tags, once each, in the owner’s order', () => {
    expect(cleanFactTags(['chase', 'key-issue', 'chase', 'rare', 7], ALL)).toEqual([
      'key-issue',
      'chase',
    ]);
    expect(cleanFactTags('key-issue', ALL)).toEqual([]);
    expect(cleanFactTags(null, ALL)).toEqual([]);
  });

  it('tidies the key issue note to one short line', () => {
    expect(cleanKeyIssueNote('  1st appearance\n of   Venom ', 60)).toBe('1st appearance of Venom');
    expect(cleanKeyIssueNote('<b>x</b>', 60)).toBe('b x /b');
    expect(cleanKeyIssueNote('a'.repeat(80), 60)).toHaveLength(60);
    expect(cleanKeyIssueNote(12, 60)).toBe('');
  });

  it('reads a listing’s tags, and for an older listing what its older fields say', () => {
    expect(factTagsOf({ factTags: ['retired', 'nope'] }, ALL)).toEqual(['retired']);
    expect(
      factTagsOf(
        {
          comicFeatures: ['key-issue', 'signed', 'variant-cover'],
          editionType: ['chase'],
          retired: 'retired',
        },
        ALL
      )
    ).toEqual(['key-issue', 'retired', 'chase', 'variant-cover']);
    // Once the seller answered, their answer is the only one
    expect(factTagsOf({ factTags: [], comicFeatures: ['key-issue'] }, ALL)).toEqual([]);
    expect(factTagsOf({ retired: 'current' }, ALL)).toEqual([]);
    expect(factTagsOf(undefined, ALL)).toEqual([]);
  });

  it('shows the note only on a key issue', () => {
    expect(keyIssueNoteOf({ factTags: ['key-issue'], keyIssueNote: ' Venom ' }, ALL, 60)).toBe(
      'Venom'
    );
    expect(keyIssueNoteOf({ factTags: ['chase'], keyIssueNote: 'Venom' }, ALL, 60)).toBe('');
  });

  it('leaves the choices the tags ask out of the older fields in the form', () => {
    const fields = [
      { key: 'universe', enumOptions: [{ option: 'marvel' }] },
      {
        key: 'comicFeatures',
        enumOptions: ['key-issue', 'first-appearance', 'variant-cover', 'signed'].map(option => ({
          option,
        })),
      },
      {
        key: 'editionType',
        enumOptions: ['numbered', 'exclusive', 'convention', 'chase', 'signed'].map(option => ({
          option,
        })),
      },
      { key: 'retired', enumOptions: [{ option: 'retired' }, { option: 'current' }] },
    ];
    const shown = withoutFactTagChoices(fields);
    expect(shown.map(f => f.key)).toEqual(['universe', 'comicFeatures', 'editionType']);
    expect(shown[1].enumOptions.map(o => o.option)).toEqual(['first-appearance', 'signed']);
    expect(shown[2].enumOptions.map(o => o.option)).toEqual(['numbered', 'convention', 'signed']);
    // The settings themselves are not changed
    expect(fields[1].enumOptions).toHaveLength(4);
  });

  it('keeps the older fields in step with the tags, only where they apply', () => {
    expect(
      olderFieldsFor(
        ['key-issue', 'chase'],
        { comicFeatures: ['signed', 'variant-cover'], editionType: null },
        ['comicFeatures']
      )
    ).toEqual({ comicFeatures: ['signed', 'key-issue'] });
    expect(
      olderFieldsFor(['exclusive', 'retired'], { editionType: ['numbered', 'chase'] }, [
        'editionType',
        'retired',
      ])
    ).toEqual({ editionType: ['numbered', 'exclusive'], retired: 'retired' });
    // Not ticked: an earlier "current" stays, an earlier "retired" goes
    expect(olderFieldsFor([], { retired: 'current' }, ['retired'])).toEqual({ retired: 'current' });
    expect(olderFieldsFor([], { retired: 'retired' }, ['retired'])).toEqual({ retired: null });
    expect(olderFieldsFor(['chase'], {}, [])).toEqual({});
  });

  it('matches a search for any of some tags', () => {
    expect(hasAnyFactTag({ factTags: ['chase'] }, ['key-issue', 'chase'], ALL)).toBe(true);
    expect(hasAnyFactTag({ factTags: ['chase'] }, ['key-issue'], ALL)).toBe(false);
    expect(hasAnyFactTag({ retired: 'retired' }, ['retired'], ALL)).toBe(true);
  });
});
