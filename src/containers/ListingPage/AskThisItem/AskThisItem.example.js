/**
 * CapeSwap AI: "Ask about this item", for the style guide. Nothing here calls the AI.
 */
import React from 'react';

import { AskThisItemBox } from './AskThisItem';

// Answers after a short wait, the way the server does
const fakeAsk = question =>
  new Promise(resolve =>
    setTimeout(
      () =>
        resolve({
          ok: true,
          kind: 'ai',
          answer: /ship/i.test(question)
            ? 'The listing says it ships in the United States for $25, with tracking. Orders over $500 ship with signature confirmation and insurance.'
            : "The listing doesn't say. Check the photos for a closer look.",
        }),
      900
    )
  );

const answers = [
  {
    question: 'Is the box sealed?',
    answer:
      'Yes. The listing says the box is sealed, with a small dent on one corner. The photos show the dent on the top left corner.',
    kind: 'ai',
  },
  {
    question: 'Is this real or fake?',
    answer:
      "CapeSwap doesn't confirm whether an item is authentic, and this answer can't either. Look closely at the photos and the listing's details. If an item turns out to be fake, the CapeSwap Guarantee gives you a full refund after you send it back.",
    kind: 'fixed',
  },
];

// The item page's width below the photo and buy box
const Column = ({ children }) => <div style={{ maxWidth: 1240 }}>{children}</div>;

const Box = props => (
  <Column>
    <AskThisItemBox onAsk={fakeAsk} {...props} />
  </Column>
);

export const AskThisItemEmpty = {
  component: Box,
  props: {},
  group: 'CapeSwap AI',
};

export const AskThisItemAnswered = {
  component: Box,
  props: { initialAnswers: answers },
  group: 'CapeSwap AI',
};

export const AskThisItemLimit = {
  component: Box,
  props: { initialAnswers: answers.slice(0, 1), initialError: 'limit-day' },
  group: 'CapeSwap AI',
};
