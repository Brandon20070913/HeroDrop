/**
 * CapeSwap AI: "Check before you publish", for the style guide.
 */
import React, { useState } from 'react';

import AiReviewBox from './AiReviewBox';

// The step's gray tile, so the example sits on the same background as in the sell form
const Tile = ({ children }) => (
  <div
    style={{
      maxWidth: 808,
      padding: 18,
      borderRadius: 24,
      backgroundColor: 'var(--hd-tile)',
    }}
  >
    {children}
  </div>
);

const Review = ({ source }) => {
  const [checks, setChecks] = useState({ condition: true });
  return (
    <Tile>
      <AiReviewBox
        meta={{ source }}
        checks={checks}
        onChange={(item, checked) => setChecks(c => ({ ...c, [item]: checked }))}
      />
    </Tile>
  );
};

export const AiReviewBeforePublish = {
  component: Review,
  props: { source: 'ebay' },
  group: 'CapeSwap AI',
};
