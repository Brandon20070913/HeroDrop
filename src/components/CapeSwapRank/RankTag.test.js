/**
 * RR-5: the rank as a tag after the seller's name on listing cards, read only from the rank the
 * server job saved ("rank": { level, seller, buyer }).
 */
import React from 'react';
import '@testing-library/jest-dom';

import { createUser } from '../../util/testData';
import {
  renderWithProviders as render,
  testingLibrary,
  withTrustSwitches,
} from '../../util/testHelpers';
import en from '../../translations/en.json';

import RankTag from './RankTag';

const { screen } = testingLibrary;

const memberWith = rank =>
  createUser('member-1', {
    profile: { displayName: 'mintoncard', metadata: rank ? { rank } : {} },
  });

const renderTag = user => render(<RankTag user={user} />, { messages: en });

describe('Rank tag', () => {
  withTrustSwitches({ ranks: true });

  it('Hero and Legend: the word, explained on hover, with nothing to press', () => {
    [['hero', 'Hero'], ['legend', 'Legend']].forEach(([level, name]) => {
      const { unmount } = renderTag(memberWith({ level, seller: level, buyer: 'rookie' }));
      expect(screen.getByText(name)).toHaveAttribute('title', `${name} rank`);
      expect(screen.queryByRole('button')).toBeNull();
      unmount();
    });
  });

  it('Rookie, nothing saved, an unknown rank or no user: nothing', () => {
    [
      memberWith({ level: 'rookie' }),
      memberWith(null),
      memberWith({ level: 'captain' }),
      null,
    ].forEach(user => {
      const { container, unmount } = renderTag(user);
      expect(container).toBeEmptyDOMElement();
      unmount();
    });
  });
});

describe('Rank tag with ranks switched off', () => {
  withTrustSwitches({ ranks: false });

  it('draws nothing', () => {
    const { container } = renderTag(memberWith({ level: 'legend' }));
    expect(container).toBeEmptyDOMElement();
  });
});
