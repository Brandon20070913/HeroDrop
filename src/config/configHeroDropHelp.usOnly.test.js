// Fix round 3 (Fix 3): CapeSwap ships within the United States only, and the help answers say
// so. No help answer mentions customs fees or shipping to another country as a choice.
const configHeroDropHelp = require('./configHeroDropHelp');

const allQuestions = () =>
  configHeroDropHelp.topics.flatMap(topic => topic.questions || topic.items || []);

const wordsOf = value =>
  Array.isArray(value) ? value.map(wordsOf).join(' ') : typeof value === 'string' ? value : '';

describe('Help answers: US-only shipping', () => {
  it('answers "Do sellers ship outside the United States?" with US only', () => {
    const question = allQuestions().find(q => q.id === 'international');
    expect(question.question).toBe('Do sellers ship outside the United States?');
    const answer = wordsOf(question.answer);
    expect(answer).toContain('CapeSwap ships within the United States only.');
    expect(answer).not.toMatch(/choice/i);
  });

  it('never mentions customs fees or international orders', () => {
    const everything = JSON.stringify(configHeroDropHelp);
    expect(everything).not.toMatch(/customs/i);
    expect(everything).not.toMatch(/international order/i);
  });
});
