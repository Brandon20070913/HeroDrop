/**
 * CapeSwap AI: Snap and list, for the style guide. Nothing here calls the AI.
 */
import React from 'react';

import SnapAndList, { SnapSummary, EbayImportLink } from './SnapAndList';
import snapCss from './SnapAndList.module.css';

// Pretends to upload a photo, the way the sell form's upload does
const fakeUpload = ({ id }) =>
  new Promise(resolve =>
    setTimeout(() => resolve({ data: { id, imageId: { uuid: `example-${id}` } } }), 600)
  );

// The step's gray tile, so the examples sit on the same background as in the sell form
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

const SnapStart = ({ mode, showImportLink }) => (
  <Tile>
    <SnapAndList
      mode={mode}
      showImportLink={showImportLink}
      onImageUpload={fakeUpload}
      listingImageConfig={{}}
      onFill={() => 0}
      onPhotosChange={() => {}}
    />
  </Tile>
);

export const SnapAndListStart = {
  component: SnapStart,
  props: { mode: 'new', showImportLink: true },
  group: 'CapeSwap AI',
};

// "Import your listings" on its own, when Snap and list is off
const ImportLinkOnly = () => (
  <Tile>
    <EbayImportLink standalone />
  </Tile>
);

export const EbayImportLinkAlone = {
  component: ImportLinkOnly,
  props: {},
  group: 'CapeSwap AI',
};

export const SnapAndListEbayDraft = {
  component: SnapStart,
  props: { mode: 'gaps' },
  group: 'CapeSwap AI',
};

const doneSuggestion = {
  status: 'allowed',
  identified: {
    brand: { value: 'Hasbro', confidence: 'high' },
    line: { value: 'Marvel Legends Retro Collection', confidence: 'high' },
    character: { value: 'Spider-Man', confidence: 'high' },
    itemNumber: { value: 'F3695', confidence: 'medium' },
    scale: { value: '6 inch', confidence: 'medium' },
    included: { value: 'Figure, 2 extra hands, web effect', confidence: 'medium' },
    itemCondition: { value: 'Sealed on the card', confidence: 'high' },
    boxCondition: { value: 'Light shelf wear, one soft corner', confidence: 'medium' },
  },
  flaws: ['Soft crease on the card’s top left corner', 'Small scuff on the bubble'],
  missing: ['The back of the card isn’t shown: add a photo of it'],
  knockoffSigns: ['The Marvel logo’s letters look thinner than usual'],
};

const Done = ({ suggestion, filledCount }) => (
  <Tile>
    <section className={snapCss.root}>
      <h2 className={snapCss.title}>Snap and list</h2>
      <SnapSummary suggestion={suggestion} filledCount={filledCount} />
    </section>
  </Tile>
);

export const SnapAndListDone = {
  component: Done,
  props: { suggestion: doneSuggestion, filledCount: 6 },
  group: 'CapeSwap AI',
};

export const SnapAndListNotAllowed = {
  component: Done,
  props: { suggestion: { status: 'not-allowed' }, filledCount: 0 },
  group: 'CapeSwap AI',
};
