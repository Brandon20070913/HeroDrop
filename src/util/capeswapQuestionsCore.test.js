/**
 * Trust rebuild (1-6): the rules for public questions and answers.
 */
import configFeatures22 from '../config/configFeatures22';
import configCapeSwapTrust from '../config/configCapeSwapTrust';
import {
  ASKERS_KEY,
  HIDDEN,
  QUESTIONS_KEY,
  addQuestion,
  answerQuestion,
  askersOf,
  cleanText,
  hideContactDetails,
  partsOf,
  questionsOf,
  savedQuestionsOf,
  textError,
  unansweredCountOf,
} from './capeswapQuestionsCore';

const hide = text =>
  hideContactDetails(text, { allowedLinkHosts: configFeatures22.allowedLinkHosts }).text;

const at = n => new Date(Date.UTC(2026, 11, 1, 12, n)).toISOString();
const qid = n => `q${`${n}`.padStart(12, '0')}`;

describe('hiding contact details', () => {
  it('leaves an ordinary question alone', () => {
    const text = 'Is the spine stress visible from the front? Issue #300, from 1991.';
    expect(hideContactDetails(text)).toEqual({ text, hidden: false });
    expect(hide('Price is $1,200.00, or 2 for $2,400?')).toBe(
      'Price is $1,200.00, or 2 for $2,400?'
    );
  });

  it('hides phone numbers, emails, links and handles', () => {
    expect(hide('Is it bagged? 555 123 4567')).toBe(`Is it bagged? ${HIDDEN}`);
    expect(hide('More photos? fan.boy99@gmail.com')).toBe(`More photos? ${HIDDEN}`);
    expect(hide('Same as https://ebay.com/itm/123 ?')).toBe(`Same as ${HIDDEN} ?`);
    expect(hide('Same as www.example.net/x?')).toBe(`Same as ${HIDDEN}`);
    expect(hide('Is it bagged? My insta is @comicvault99. Thanks')).toBe(
      `Is it bagged? ${HIDDEN} Thanks`
    );
    expect(hide('write to name (at) gmail (dot) com')).toBe(`write to ${HIDDEN}`);
  });

  it('hides a whole sentence that still points off CapeSwap', () => {
    expect(hide('Was it stored bagged? Zelle me and skip the fees.')).toBe(
      `Was it stored bagged? ${HIDDEN}`
    );
    expect(hide('five five five one two three four five six seven')).toBe(HIDDEN);
    expect(hide('text me')).toBe(HIDDEN);
  });

  it('keeps links to CapeSwap and the carriers', () => {
    const text = 'Does it ship with USPS? Tracking on usps.com is fine.';
    expect(hide(text)).toBe(text);
  });
});

describe('text', () => {
  it('tidies spaces and line breaks and cuts to the length', () => {
    expect(cleanText('  a   b \r\n\n\n\n c  ', 100)).toBe('a b\n\nc');
    expect(cleanText('abcdef', 3)).toBe('abc');
  });

  it('says what is wrong', () => {
    expect(textError('   ', 300)).toBe('empty');
    expect(textError('hi', 300)).toBe('short');
    expect(textError('x'.repeat(301), 300)).toBe('long');
    expect(textError('Is it signed?', 300)).toBeNull();
  });
});

describe('the saved list', () => {
  it('keeps only well formed items, newest first', () => {
    const metadata = {
      [QUESTIONS_KEY]: [
        { id: qid(1), q: 'Old one', at: at(1), a: 'Yes', aAt: at(5) },
        { id: 'bad id', q: 'x', at: at(2) },
        { id: qid(3), q: '', at: at(3) },
        { id: qid(4), q: 'New one', at: at(4) },
        { id: qid(5), q: 'Answer without a time', at: at(2), a: 'Hm' },
      ],
    };
    expect(savedQuestionsOf(metadata).map(q => q.id)).toEqual([qid(4), qid(5), qid(1)]);
    expect(questionsOf(metadata)[2]).toEqual({
      id: qid(1),
      question: 'Old one',
      askedAt: at(1),
      answer: 'Yes',
      answeredAt: at(5),
    });
    expect(questionsOf(metadata)[1].answer).toBeNull();
    expect(unansweredCountOf(metadata)).toBe(2);
    expect(savedQuestionsOf({})).toEqual([]);
    expect(savedQuestionsOf({ [QUESTIONS_KEY]: 'nope' })).toEqual([]);
  });

  it('reads who asked from private data', () => {
    expect(askersOf({ [ASKERS_KEY]: { [qid(1)]: 'user-1', bad: 'user-2', [qid(2)]: 5 } })).toEqual({
      [qid(1)]: 'user-1',
    });
    expect(askersOf({})).toEqual({});
  });

  it('splits the text around hidden parts', () => {
    expect(partsOf(`Call ${HIDDEN} now`)).toEqual([
      { hidden: false, text: 'Call ' },
      { hidden: true, text: '' },
      { hidden: false, text: ' now' },
    ]);
  });
});

describe('asking', () => {
  const rules = configCapeSwapTrust.questions;

  it('adds the question first and remembers who asked', () => {
    const result = addQuestion({
      list: [{ id: qid(1), q: 'Older', at: at(1) }],
      askers: { [qid(1)]: 'user-1' },
      askerId: 'user-2',
      id: qid(2),
      question: 'Newer',
      at: at(2),
    });
    expect(result.ok).toBe(true);
    expect(result.list.map(q => q.id)).toEqual([qid(2), qid(1)]);
    expect(result.askers).toEqual({ [qid(1)]: 'user-1', [qid(2)]: 'user-2' });
  });

  it('allows only a few unanswered questions per member on one listing', () => {
    const list = Array.from({ length: rules.maxOpenPerAsker }, (_, i) => ({
      id: qid(i + 1),
      q: `Question ${i + 1}`,
      at: at(i + 1),
    }));
    const askers = list.reduce((acc, q) => ({ ...acc, [q.id]: 'user-1' }), {});
    const params = { list, askers, id: qid(99), question: 'One more', at: at(50) };
    expect(addQuestion({ ...params, askerId: 'user-1' })).toEqual({ ok: false, error: 'open' });
    expect(addQuestion({ ...params, askerId: 'user-2' }).ok).toBe(true);
  });

  it('past the most kept, the oldest answered question drops off with its asker', () => {
    const max = rules.maxPerListing;
    const list = Array.from({ length: max }, (_, i) => ({
      id: qid(i + 1),
      q: `Question ${i + 1}`,
      at: at(max - i),
      ...(i >= max - 2 ? { a: 'Yes', aAt: at(59) } : {}),
    }));
    const askers = list.reduce((acc, q, i) => ({ ...acc, [q.id]: `user-${i}` }), {});
    const result = addQuestion({
      list,
      askers,
      askerId: 'user-new',
      id: qid(500),
      question: 'Newest',
      at: at(59),
    });
    expect(result.ok).toBe(true);
    expect(result.list).toHaveLength(max);
    // The last item in the list is the oldest; it was answered, so it went
    expect(result.list.find(q => q.id === qid(max))).toBeUndefined();
    expect(result.list.find(q => q.id === qid(max - 1))).toBeDefined();
    expect(result.askers[qid(max)]).toBeUndefined();
    expect(result.askers[qid(500)]).toBe('user-new');
  });

  it('when every kept question still waits for an answer, no more can be asked', () => {
    const max = rules.maxPerListing;
    const list = Array.from({ length: max }, (_, i) => ({
      id: qid(i + 1),
      q: `Question ${i + 1}`,
      at: at(i),
    }));
    expect(
      addQuestion({ list, askers: {}, askerId: 'u', id: qid(500), question: 'x?', at: at(59) })
    ).toEqual({ ok: false, error: 'full' });
  });

  it('stays under the size limit too', () => {
    const long = 'x'.repeat(rules.questionMaxLength);
    const many = Math.ceil(rules.maxBytes / rules.questionMaxLength) + 2;
    const list = Array.from({ length: many }, (_, i) => ({
      id: qid(i + 1),
      q: long,
      at: at(i),
      a: long,
      aAt: at(i),
    }));
    const result = addQuestion({
      list,
      askers: {},
      askerId: 'u',
      id: qid(500),
      question: long,
      at: at(59),
    });
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result.list).length).toBeLessThanOrEqual(rules.maxBytes);
  });
});

describe('answering', () => {
  const list = [
    { id: qid(1), q: 'Is it signed?', at: at(1) },
    { id: qid(2), q: 'Boxed?', at: at(2), a: 'Yes', aAt: at(3) },
  ];

  it('saves the answer once', () => {
    const result = answerQuestion({ list, id: qid(1), answer: 'No', at: at(9) });
    expect(result.ok).toBe(true);
    expect(result.list[0]).toEqual({
      id: qid(1),
      q: 'Is it signed?',
      at: at(1),
      a: 'No',
      aAt: at(9),
    });
    expect(answerQuestion({ list, id: qid(2), answer: 'No', at: at(9) })).toEqual({
      ok: false,
      error: 'answered',
    });
    expect(answerQuestion({ list, id: qid(7), answer: 'No', at: at(9) })).toEqual({
      ok: false,
      error: 'not-found',
    });
  });
});
