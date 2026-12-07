import { conditionFromAnswers, plainConditionLine, missingText } from './capeswapCondition';

const options = ['new-sealed', 'like-new', 'good', 'graded'].map(option => ({ option }));

describe('Condition in 3 taps', () => {
  it('sets the condition to match the answers, and keeps a graded item graded', () => {
    const pick = (box, contents, flaws, current) =>
      conditionFromAnswers({ box, contents, flaws }, current, options);
    expect(pick('sealed', 'complete', 'none')).toBe('new-sealed');
    expect(pick('opened', 'complete', 'none')).toBe('like-new');
    expect(pick('opened', 'complete', 'minor')).toBe('good');
    expect(pick('no-box', 'missing', 'none')).toBe('good');
    expect(pick('opened', 'complete', 'none', 'graded')).toBe('graded');
    expect(conditionFromAnswers({ box: 'sealed' }, null, [])).toBeNull();
  });

  it('writes a plain line from the answers when the AI is not there', () => {
    const intl = {
      formatMessage: ({ id }) =>
        id
          .split('.')
          .slice(-2)
          .join(':'),
    };
    const line = plainConditionLine(
      { box: 'opened', contents: 'complete', flaws: 'minor' },
      'scuff on boot',
      intl
    );
    expect(line).toBe('box:opened contents:complete flaws:minor scuff on boot.');
  });

  it('lists what is missing', () => {
    expect(
      missingText([
        { name: 'hands', count: 2, have: false },
        { name: 'stand', count: 1, have: false },
        { name: 'figure', count: 1, have: true },
      ])
    ).toBe('2 hands, 1 stand');
    expect(missingText([{ name: 'figure', have: true }])).toBeNull();
  });
});
