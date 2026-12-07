/**
 * Add all your photos at once, for the style guide. Nothing here calls the AI or Sharetribe.
 * The board example works: photos can be selected, moved, dragged, reordered and deleted.
 */
import React, { useRef, useState } from 'react';

import * as core from '../../../util/capeswapPhotoCore';

import PhotoSorterView from './PhotoSorterView';
import pageCss from '../CapeSwapEbayImportPage.module.css';

const noop = () => {};

// Plain colored squares with a simple shape stand in for the seller's photos
const COLORS = ['#FFE3DD', '#DDE8FF', '#FFF1C2', '#EADFFF', '#F5F4F7', '#FFF8EC'];
const fakePhoto = n => {
  const color = COLORS[n % COLORS.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${color}"/><rect x="${22 +
    (n % 3) * 6}" y="${18 +
    (n % 4) * 4}" width="46" height="60" rx="8" fill="#16141C" opacity="0.22"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const DRAFTS = {
  d1: { title: 'LEGO Star Wars 75192 Millennium Falcon Ultimate Collector Series', photoCount: 0 },
  d2: { title: 'Hasbro Marvel Legends Retro Spider-Man 6 inch figure', photoCount: 0 },
  d3: { title: 'Harry Potter Noble Collection Hermione Granger wand', photoCount: 2 },
  d4: { title: 'Batman #423 CGC 9.6 McFarlane cover', photoCount: 0 },
  d5: { title: 'Funko Pop Disney Stitch 159', photoCount: 0 },
  d6: { title: 'Hot Toys Iron Man Mark III 1/6 scale figure', photoCount: 0 },
};

const PHOTO_IDS = Array.from({ length: 17 }, (_, i) => `p${i + 1}`);
const PHOTOS = PHOTO_IDS.reduce(
  (all, id, i) => ({ ...all, [id]: { name: `IMG_${2041 + i}.jpg`, thumbUrl: fakePhoto(i) } }),
  {}
);

const startBoard = () => {
  let board = core.createBoard(Object.keys(DRAFTS), PHOTO_IDS);
  board = core.movePhotos(board, ['p1', 'p2', 'p3', 'p4'], 'd1', { how: 'name' });
  board = core.movePhotos(board, ['p5', 'p6', 'p7'], 'd2', { how: 'ai-high' });
  board = core.movePhotos(board, ['p8', 'p9'], 'd3', { how: 'ai-medium' });
  board = core.movePhotos(board, ['p10', 'p11', 'p12'], 'd4', { how: 'group' });
  board = core.noteUnsorted(board, ['p13', 'p14', 'p15'], 'not-sure', 'd5');
  board = core.noteUnsorted(board, ['p16'], 'no-match');
  board = core.noteUnsorted(board, ['p17'], 'unreadable');
  return board;
};

const GROUP_OF = { p13: 'g7', p14: 'g7', p15: 'g7', p16: 'g8', p17: 'g9' };

// The page column, as on the page itself
const Column = ({ children }) => <div className={pageCss.content}>{children}</div>;

const BoardDemo = props => {
  const [board, setBoard] = useState(startBoard);
  const [selectedId, setSelectedId] = useState(props.selectedId || null);
  const dragRef = useRef([]);
  return (
    <Column>
      <PhotoSorterView
        phase="board"
        aiOn
        board={board}
        photos={{ ...PHOTOS, p17: { name: 'IMG_2057.HEIC', thumbUrl: null } }}
        drafts={DRAFTS}
        groupOf={GROUP_OF}
        aiNote={props.aiNote || null}
        selectedId={selectedId}
        failedIds={props.failedIds || []}
        addResult={props.addResult || null}
        onSelect={setSelectedId}
        onMove={(ids, target) => setBoard(b => core.movePhotos(b, ids, target))}
        onReorder={(id, index) => setBoard(b => core.reorderPhoto(b, id, index))}
        onRemove={ids => setBoard(b => core.removePhotos(b, ids))}
        onDragPhotos={ids => {
          dragRef.current = ids;
        }}
        onDropOn={(target, index) => {
          const ids = dragRef.current;
          dragRef.current = [];
          setBoard(b => core.movePhotos(b, ids, target, { index }));
        }}
        onDragEnd={noop}
        onAdd={noop}
        onRetry={noop}
        onStartOver={() => setBoard(startBoard())}
      />
    </Column>
  );
};

const StaticView = props => (
  <Column>
    <PhotoSorterView photos={PHOTOS} drafts={DRAFTS} {...props} />
  </Column>
);

const example = (component, props = {}) => ({ component, props, group: 'CapeSwap AI' });

export const PhotosPick = example(StaticView, {
  phase: 'pick',
  aiOn: true,
  onPickFiles: noop,
  onPickDropped: noop,
});

export const PhotosPickAiOff = example(StaticView, {
  phase: 'pick',
  aiOn: false,
  pickNote: { id: 'HeroDrop.ai.photos.notPhotos', values: { count: 2 } },
  onPickFiles: noop,
  onPickDropped: noop,
});

export const PhotosReading = example(StaticView, {
  phase: 'reading',
  progress: { done: 118, total: 240 },
});

export const PhotosSorting = example(StaticView, {
  phase: 'sorting',
  progress: { done: 12, total: 41 },
});

export const PhotosBoard = example(BoardDemo, {});

export const PhotosBoardSelected = example(BoardDemo, { selectedId: 'p6' });

export const PhotosBoardAiLimit = example(BoardDemo, { aiNote: 'ai-limit', selectedId: 'p16' });

export const PhotosAddedWithFailures = example(BoardDemo, {
  addResult: { added: 31, drafts: 8, failed: 2 },
  failedIds: ['p9'],
});
