const { checkSuggestion, readListingWords, SYSTEM_RULES, SCHEMA } = require('./factTags');

describe('Collector fact tags (22 features, 21): the AI suggestions', () => {
  it('keeps only the five tags, once each, with a short reason', () => {
    expect(
      checkSuggestion({
        tags: [
          { tag: 'chase', reason: 'The title says Chase.' },
          { tag: 'key-issue', reason: 'Collectors know this issue as a key.' },
          { tag: 'chase', reason: 'Again.' },
          { tag: 'signed', reason: 'Not one of the five.' },
        ],
        keyIssueNote: ' 1st appearance of Venom ',
      })
    ).toEqual({
      tags: [
        { tag: 'key-issue', reason: 'Collectors know this issue as a key.' },
        { tag: 'chase', reason: 'The title says Chase.' },
      ],
      keyIssueNote: '1st appearance of Venom',
    });
  });

  it('gives a note only with Key issue', () => {
    expect(
      checkSuggestion({ tags: [{ tag: 'retired', reason: 'Set retired.' }], keyIssueNote: 'Venom' })
    ).toEqual({ tags: [{ tag: 'retired', reason: 'Set retired.' }], keyIssueNote: '' });
  });

  it('never passes on a verdict about real or fake, or a value', () => {
    const answer = checkSuggestion({
      tags: [
        { tag: 'exclusive', reason: 'The sticker looks authentic.' },
        { tag: 'chase', reason: 'The title says Chase.' },
      ],
      keyIssueNote: null,
    });
    expect(answer.tags.map(t => t.tag)).toEqual(['chase']);
    expect(SYSTEM_RULES).toContain('Never say whether an item is real');
  });

  it('copes with an answer that makes no sense', () => {
    expect(checkSuggestion(null)).toEqual({ tags: [], keyIssueNote: '' });
    expect(checkSuggestion({ tags: 'chase' })).toEqual({ tags: [], keyIssueNote: '' });
  });

  it('tidies what the browser sends', () => {
    expect(readListingWords({ title: ' <b>Hulk</b>  181 ', description: 5 })).toEqual({
      title: 'b Hulk /b 181',
      description: '',
    });
  });

  it('only lets the AI answer with the five tags', () => {
    expect(SCHEMA.properties.tags.items.properties.tag.enum).toEqual([
      'key-issue',
      'retired',
      'exclusive',
      'chase',
      'variant-cover',
    ]);
  });
});
