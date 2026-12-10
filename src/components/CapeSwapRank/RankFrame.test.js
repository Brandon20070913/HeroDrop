/**
 * Trust rebuild (6-3): the rank frame around a profile photo, read only from the rank the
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
import { savedRankOf } from '../../util/capeswapRanks';

import RankFrame from './RankFrame';

const { screen } = testingLibrary;

const memberWith = rank =>
  createUser('member-1', {
    profile: { displayName: 'mintoncard', metadata: rank ? { rank } : {} },
  });

const renderFrame = (user, size = 'large') =>
  render(
    <RankFrame user={user} size={size}>
      <span data-testid="avatar">MC</span>
    </RankFrame>,
    { messages: en }
  );

describe('Rank frame', () => {
  withTrustSwitches({ ranks: true });

  it('Hero: a frame with the "Hero" tag, read out as "Hero rank"', () => {
    const { container } = renderFrame(
      memberWith({ level: 'hero', seller: 'hero', buyer: 'rookie' })
    );
    expect(screen.getByTestId('avatar')).toBeInTheDocument();
    expect(screen.getByText('Hero rank')).toBeInTheDocument();
    expect(container.firstChild.className).toMatch(/hero/);
  });

  it('Legend: the Legend frame, the same on every size', () => {
    const legend = memberWith({ level: 'legend', seller: 'rookie', buyer: 'legend' });
    const { container, unmount } = renderFrame(legend, 'small');
    expect(screen.getByText('Legend rank')).toBeInTheDocument();
    expect(container.firstChild.className).toMatch(/legend/);
    unmount();
    renderFrame(legend, 'large');
    expect(screen.getByText('Legend rank')).toBeInTheDocument();
  });

  it('Rookie, nothing saved, or an unknown rank: the photo alone', () => {
    [{ level: 'rookie' }, null, { level: 'captain' }, 'legend'].forEach(rank => {
      const { container, unmount } = renderFrame(memberWith(rank));
      expect(container.firstChild).toBe(screen.getByTestId('avatar'));
      unmount();
    });
  });
});

describe('Rank frame with ranks switched off', () => {
  withTrustSwitches({ ranks: false });

  it('draws no frame and reads no rank', () => {
    const user = memberWith({ level: 'legend', seller: 'legend', buyer: 'rookie' });
    expect(savedRankOf(user)).toBeNull();
    const { container } = renderFrame(user);
    expect(container.firstChild).toBe(screen.getByTestId('avatar'));
  });
});
