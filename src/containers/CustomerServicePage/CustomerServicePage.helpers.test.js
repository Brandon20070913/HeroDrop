import {
  linkTargetsOf,
  questionIdsOf,
  searchQuestions,
  splitLinks,
  topicAnchor,
} from './CustomerServicePage.helpers';

const topics = [
  {
    id: 'returns',
    questions: [
      {
        id: 'refund-amount',
        question: 'How much is refunded?',
        answer: ['The item price and the shipping you paid. See the [rules](returns).'],
      },
      {
        id: 'item-damaged',
        question: "My item arrived damaged and it hasn't been fixed",
        answer: ['Open the order and [email us](email).', ['Photos help', 'Keep the box']],
      },
    ],
  },
  {
    id: 'account',
    questions: [
      {
        id: 'reset-password',
        question: 'How do I reset my password?',
        answer: ['Use the [reset page](recoverPassword). A refund is not involved.'],
      },
    ],
  },
];
const topicNames = { returns: 'Returns and refunds', account: 'Account' };

describe('splitLinks', () => {
  it('splits a line into words and links', () => {
    expect(splitLinks('Read the [Fees page](fees) for more.')).toEqual([
      { text: 'Read the ' },
      { text: 'Fees page', target: 'fees' },
      { text: ' for more.' },
    ]);
  });

  it('handles a line that starts or ends with a link, and a line with none', () => {
    expect(splitLinks('[Sign in](login)')).toEqual([{ text: 'Sign in', target: 'login' }]);
    expect(splitLinks('Go to [another question](#reset-password)')).toEqual([
      { text: 'Go to ' },
      { text: 'another question', target: '#reset-password' },
    ]);
    expect(splitLinks('No links here.')).toEqual([{ text: 'No links here.' }]);
    expect(splitLinks(undefined)).toEqual([]);
  });
});

describe('linkTargetsOf', () => {
  it('finds the links in every line, lists included', () => {
    expect(linkTargetsOf(topics[0].questions[1].answer)).toEqual(['email']);
    expect(linkTargetsOf(['[a](fees) and [b](#x)', ['[c](orders)']])).toEqual([
      'fees',
      '#x',
      'orders',
    ]);
  });
});

describe('searchQuestions', () => {
  it('finds nothing for an empty search', () => {
    expect(searchQuestions('', topics, topicNames)).toEqual([]);
    expect(searchQuestions('   ', topics, topicNames)).toEqual([]);
  });

  it('puts questions with the word in the question first', () => {
    expect(searchQuestions('refund', topics, topicNames).map(r => r.id)).toEqual([
      'refund-amount',
      'item-damaged',
      'reset-password',
    ]);
  });

  it('needs every typed word, in any order, and ignores capitals', () => {
    expect(searchQuestions('PASSWORD reset', topics, topicNames).map(r => r.id)).toEqual([
      'reset-password',
    ]);
    expect(searchQuestions('password shipping', topics, topicNames)).toEqual([]);
  });

  it('finds "refunds" as "refund", and "hasnt" as "hasn\'t"', () => {
    expect(searchQuestions('refunds', topics, topicNames).length).toBeGreaterThan(0);
    expect(searchQuestions('hasnt', topics, topicNames).map(r => r.id)).toEqual(['item-damaged']);
    expect(searchQuestions("hasn't", topics, topicNames).map(r => r.id)).toEqual(['item-damaged']);
  });

  it('searches the words of a link but not where it goes', () => {
    expect(searchQuestions('recoverPassword', topics, topicNames)).toEqual([]);
    expect(searchQuestions('page', topics, topicNames).map(r => r.id)).toEqual(['reset-password']);
  });

  it("searches the topic's name and returns the question with its topic", () => {
    expect(searchQuestions('account', topics, topicNames)).toEqual([
      { id: 'reset-password', question: 'How do I reset my password?', topicId: 'account' },
    ]);
  });

  it('finds nothing for a word that is nowhere', () => {
    expect(searchQuestions('zzzzqx', topics, topicNames)).toEqual([]);
  });
});

describe('questionIdsOf and topicAnchor', () => {
  it('lists every question id, and names the topic anchors', () => {
    expect([...questionIdsOf(topics)]).toEqual(['refund-amount', 'item-damaged', 'reset-password']);
    expect(questionIdsOf(undefined).size).toEqual(0);
    expect(topicAnchor('fees')).toEqual('topic-fees');
  });
});
