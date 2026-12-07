import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';

import { useIntl } from '../../../util/reactIntl';
import { getListingImageMaxCount } from '../../../util/configHelpers';
import * as core from '../../../util/capeswapPhotoCore';
import {
  addPhotosToDraft,
  analyzePhoto,
  cleanPhotoForUpload,
  createAiMatcher,
  filesFromDrop,
  isPhotoFile,
  runLimited,
  sortIntoDrafts,
  uploadListingPhoto,
} from '../../../util/capeswapPhotos';

import PhotoSorterView from './PhotoSorterView';

/**
 * Add all your photos at once, on the eBay import page.
 *
 * The seller drops in all their photos. They are read on the seller's own device, sorted into
 * the drafts (file names first, then photos taken together, then the AI for the groups left),
 * and shown on a board. Nothing is uploaded until "Looks right, add photos": then each photo is
 * cleaned of its location and camera details, uploaded like a sell-form photo, and added to its
 * draft. Nothing is published. A photo that fails stays on the board with "Try again".
 *
 * @param {Object} props
 * @param {Array} props.drafts the seller's eBay drafts: [{ id, title, listingType, photoCount,
 *   itemNumber, customLabel }]
 * @param {boolean} props.aiOn the AI sorts photos (the server's AI_PHOTO_MATCH_ENABLED)
 * @param {Array} props.listingTypes the site's listing types, for the photo limit set in Console
 * @param {Function} props.onPhotosAdded called after photos were added, to show the drafts anew
 */
const PhotoSorter = props => {
  const { drafts = [], aiOn = false, listingTypes = [], onPhotosAdded = () => {} } = props;
  const intl = useIntl();
  const dispatch = useDispatch();

  const [phase, setPhase] = useState('pick');
  const [progress, setProgress] = useState(null);
  const [pickNote, setPickNote] = useState(null);
  const [board, setBoard] = useState(null);
  const [photos, setPhotos] = useState({});
  const [groupOf, setGroupOf] = useState({});
  const [aiNote, setAiNote] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [failedIds, setFailedIds] = useState([]);
  const [addResult, setAddResult] = useState(null);

  // The seller's files stay in the browser, by photo ID, until they are added or let go
  const filesRef = useRef(new Map());
  // Photos already uploaded, so "Try again" never uploads one twice
  const imageIdsRef = useRef(new Map());
  const thumbsRef = useRef([]);
  const dragRef = useRef([]);
  const nextIdRef = useRef(1);
  const fileNumberRef = useRef(1);
  const mountedRef = useRef(true);

  const letGoOfPhotos = useCallback(() => {
    thumbsRef.current.forEach(url => URL.revokeObjectURL(url));
    thumbsRef.current = [];
    filesRef.current = new Map();
    imageIdsRef.current = new Map();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      letGoOfPhotos();
    };
  }, [letGoOfPhotos]);

  // Leaving the page while photos wait to be added asks first
  const placed = board ? core.boardCounts(board).placed : 0;
  const waiting =
    ['reading', 'sorting', 'adding'].includes(phase) || (phase === 'board' && placed > 0);
  useEffect(() => {
    if (!waiting || typeof window === 'undefined') {
      return undefined;
    }
    const warn = e => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [waiting]);

  const draftsById = drafts.reduce(
    (all, d) => ({ ...all, [d.id]: { title: d.title, photoCount: d.photoCount || 0 } }),
    {}
  );

  // Room left in each draft, when Console limits photos per listing (no limit is set today)
  const room = (() => {
    const left = {};
    drafts.forEach(d => {
      const type = listingTypes.find(t => t.listingType === d.listingType);
      const max = getListingImageMaxCount(type);
      if (Number.isFinite(max)) {
        left[d.id] = Math.max(0, max - (d.photoCount || 0));
      }
    });
    return Object.keys(left).length ? left : null;
  })();

  const start = async picked => {
    const chosen = picked.filter(p => isPhotoFile(p.file));
    const notPhotos = picked.length - chosen.length;
    if (chosen.length === 0) {
      setPickNote({ id: 'HeroDrop.ai.photos.noPhotos' });
      return;
    }
    const taken = chosen.slice(0, core.PHOTOS_PER_BATCH);
    const note =
      chosen.length > taken.length
        ? {
            id: 'HeroDrop.ai.photos.tooMany',
            values: { count: chosen.length, max: core.PHOTOS_PER_BATCH },
          }
        : notPhotos > 0
        ? { id: 'HeroDrop.ai.photos.notPhotos', values: { count: notPhotos } }
        : null;

    letGoOfPhotos();
    setAddResult(null);
    setFailedIds([]);
    setSelectedId(null);
    setPickNote(note);
    setPhase('reading');
    setProgress({ done: 0, total: taken.length });

    const firstId = nextIdRef.current;
    nextIdRef.current += taken.length;
    const analyzed = new Array(taken.length);
    let done = 0;
    await runLimited(taken, 2, async ({ file, path }, i) => {
      const id = `photo-${firstId + i}`;
      filesRef.current.set(id, file);
      const info = await analyzePhoto(file, id, path);
      if (info.thumbUrl) {
        thumbsRef.current.push(info.thumbUrl);
      }
      analyzed[i] = info;
      done += 1;
      if (mountedRef.current) {
        setProgress({ done, total: taken.length });
      }
    });
    if (!mountedRef.current) {
      return;
    }

    setPhase('sorting');
    setProgress(null);
    let sorted;
    try {
      sorted = await sortIntoDrafts({
        photos: analyzed,
        drafts: drafts.map(d => ({
          id: d.id,
          itemNumber: d.itemNumber,
          customLabel: d.customLabel,
          hasPhotos: (d.photoCount || 0) > 0,
        })),
        ai: aiOn ? createAiMatcher(id => filesRef.current.get(id)) : null,
        room,
        onProgress: p => {
          if (mountedRef.current) {
            setProgress(p);
          }
        },
      });
    } catch (e) {
      // Whatever went wrong, every photo is kept: all in Unsorted
      const all = core.createBoard(drafts.map(d => d.id), analyzed.map(p => p.id));
      sorted = {
        board: core.noteUnsorted(all, all.unsorted, 'ai-failed'),
        groupOf: {},
        aiNote: 'ai-failed',
      };
    }
    if (!mountedRef.current) {
      return;
    }
    setPhotos(
      analyzed.reduce((all, p) => ({ ...all, [p.id]: { name: p.name, thumbUrl: p.thumbUrl } }), {})
    );
    setGroupOf(sorted.groupOf);
    setAiNote(sorted.aiNote);
    setBoard(sorted.board);
    setProgress(null);
    setPhase('board');
  };

  const onPickFiles = files =>
    start(files.map(file => ({ file, path: file.webkitRelativePath || file.name })));

  const onPickDropped = dataTransfer => {
    filesFromDrop(dataTransfer).then(found => {
      if (mountedRef.current && found.length > 0) {
        start(found);
      }
    });
  };

  const onMove = (ids, target) => {
    setBoard(b => core.movePhotos(b, ids, target, { how: 'hand', room }));
  };

  const onReorder = (photoId, index) => {
    setBoard(b => core.reorderPhoto(b, photoId, index));
  };

  const onRemove = ids => {
    setBoard(b => core.removePhotos(b, ids));
    if (ids.includes(selectedId)) {
      setSelectedId(null);
    }
  };

  const onDragPhotos = ids => {
    dragRef.current = ids;
  };

  const onDragEnd = () => {
    dragRef.current = [];
  };

  const onDropOn = (target, index) => {
    const ids = dragRef.current;
    dragRef.current = [];
    if (!ids.length) {
      return;
    }
    setBoard(b => {
      const from = core.placeOf(b, ids[0]);
      if (from === target && target === core.UNSORTED) {
        return b;
      }
      if (ids.length === 1 && from === target) {
        // Along the same draft's row: a new place, the same photos
        const row = b.drafts[target];
        const old = row.indexOf(ids[0]);
        const to = Number.isInteger(index) ? (old < index ? index - 1 : index) : row.length - 1;
        return core.reorderPhoto(b, ids[0], to);
      }
      return core.movePhotos(b, ids, target, { how: 'hand', index, room });
    });
  };

  const onAdd = async () => {
    if (!board) {
      return;
    }
    const plan = board.order
      .filter(d => board.drafts[d].length > 0)
      .map(d => ({ draftId: d, photoIds: [...board.drafts[d]] }));
    const total = plan.reduce((n, p) => n + p.photoIds.length, 0);
    if (total === 0) {
      return;
    }
    setPhase('adding');
    setSelectedId(null);
    setAddResult(null);
    setProgress({ done: 0, total });

    let done = 0;
    let draftsAdded = 0;
    const added = [];
    const failed = [];
    await runLimited(plan, 2, async ({ draftId, photoIds }) => {
      const ready = [];
      // One photo after another, so each draft gets them in the order on the board
      for (let i = 0; i < photoIds.length; i += 1) {
        const photoId = photoIds[i];
        try {
          let imageId = imageIdsRef.current.get(photoId);
          if (!imageId) {
            const number = fileNumberRef.current;
            fileNumberRef.current += 1;
            const clean = await cleanPhotoForUpload(filesRef.current.get(photoId), number);
            imageId = await dispatch(uploadListingPhoto(clean));
            imageIdsRef.current.set(photoId, imageId);
          }
          ready.push({ photoId, imageId });
        } catch (e) {
          failed.push(photoId);
        }
        done += 1;
        if (mountedRef.current) {
          setProgress({ done, total });
        }
      }
      if (ready.length > 0) {
        try {
          await dispatch(addPhotosToDraft(draftId, ready.map(r => r.imageId)));
          added.push(...ready.map(r => r.photoId));
          draftsAdded += 1;
        } catch (e) {
          failed.push(...ready.map(r => r.photoId));
        }
      }
    });
    if (!mountedRef.current) {
      return;
    }

    added.forEach(id => {
      const url = photos[id]?.thumbUrl;
      if (url) {
        URL.revokeObjectURL(url);
      }
      filesRef.current.delete(id);
      imageIdsRef.current.delete(id);
    });
    const next = core.clearAddedPhotos(board, added);
    const left = next.unsorted.length + core.boardCounts(next).placed;
    setFailedIds(failed);
    setAddResult({ added: added.length, drafts: draftsAdded, failed: failed.length });
    setBoard(next);
    setProgress(null);
    setPhase(left > 0 ? 'board' : 'pick');
    if (left === 0) {
      letGoOfPhotos();
    }
    if (added.length > 0) {
      onPhotosAdded();
    }
  };

  const onStartOver = () => {
    const sure =
      placed === 0 ||
      typeof window === 'undefined' ||
      window.confirm(intl.formatMessage({ id: 'HeroDrop.ai.photos.startOverCheck' }));
    if (!sure) {
      return;
    }
    letGoOfPhotos();
    setBoard(null);
    setPhotos({});
    setGroupOf({});
    setAiNote(null);
    setSelectedId(null);
    setFailedIds([]);
    setAddResult(null);
    setPickNote(null);
    setPhase('pick');
  };

  return (
    <PhotoSorterView
      phase={phase}
      aiOn={aiOn}
      progress={progress}
      pickNote={pickNote}
      board={board}
      photos={photos}
      drafts={draftsById}
      groupOf={groupOf}
      aiNote={aiNote}
      selectedId={selectedId}
      failedIds={failedIds}
      addResult={addResult}
      onPickFiles={onPickFiles}
      onPickDropped={onPickDropped}
      onSelect={setSelectedId}
      onMove={onMove}
      onReorder={onReorder}
      onRemove={onRemove}
      onDragPhotos={onDragPhotos}
      onDropOn={onDropOn}
      onDragEnd={onDragEnd}
      onAdd={onAdd}
      onRetry={onAdd}
      onStartOver={onStartOver}
    />
  );
};

export default PhotoSorter;
