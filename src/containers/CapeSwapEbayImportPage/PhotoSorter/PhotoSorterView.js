import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { UNSORTED, boardCounts, draftSureness } from '../../../util/capeswapPhotoCore';

import pageCss from '../CapeSwapEbayImportPage.module.css';
import css from './PhotoSorter.module.css';

const ACCEPT = 'image/*,.heic,.heif';
const MAX_TITLE = 70;
// Why a group is in Unsorted, when it is worth saying under the group
const GROUP_NOTES = ['unreadable', 'full', 'not-sure', 'no-match', 'ai-cap'];

const shortTitle = title =>
  title && title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title || '';

// Photos in Unsorted, side by side with the photos they were taken with
const unsortedClusters = (unsorted, groupOf = {}) => {
  const clusters = [];
  unsorted.forEach(id => {
    const group = groupOf[id] || id;
    const last = clusters[clusters.length - 1];
    if (last && last.group === group) {
      last.photoIds.push(id);
    } else {
      clusters.push({ group, photoIds: [id] });
    }
  });
  return clusters;
};

const Spinner = () => <span className={pageCss.spinner} aria-hidden="true" />;

/**
 * A drop-down of drafts: choosing one moves the photos there at once.
 */
const MoveSelect = props => {
  const { id, labelId, photoIds, board, drafts, exclude, includeUnsorted, onMove } = props;
  const intl = useIntl();
  const label = intl.formatMessage({ id: labelId });
  return (
    <span className={css.selectWrap}>
      <label htmlFor={id} className={pageCss.srOnly}>
        {label}
      </label>
      <select
        id={id}
        className={css.select}
        value=""
        onChange={e => {
          if (e.target.value) {
            onMove(photoIds, e.target.value);
          }
        }}
      >
        <option value="">{label}</option>
        {includeUnsorted ? (
          <option value={UNSORTED}>
            {intl.formatMessage({ id: 'HeroDrop.ai.photos.unsortedTitle' })}
          </option>
        ) : null}
        {board.order
          .filter(draftId => draftId !== exclude)
          .map(draftId => (
            <option key={draftId} value={draftId}>
              {shortTitle(drafts[draftId]?.title)}
            </option>
          ))}
      </select>
    </span>
  );
};

/**
 * What can be done with the selected photo: in a draft, make it the main photo, move it along
 * the row, move it to another draft or back to Unsorted; in Unsorted, move it or delete it.
 */
const PhotoActions = props => {
  const { photoId, place, index, count, board, drafts, onMove, onReorder, onRemove } = props;
  const intl = useIntl();
  const inDraft = place !== UNSORTED;
  return (
    <div
      className={css.actions}
      role="group"
      aria-label={intl.formatMessage({ id: 'HeroDrop.ai.photos.photoActions' })}
    >
      {inDraft ? (
        <>
          <button
            type="button"
            className={css.actionButton}
            disabled={index === 0}
            onClick={() => onReorder(photoId, 0)}
          >
            <FormattedMessage id="HeroDrop.ai.photos.makeMain" />
          </button>
          <button
            type="button"
            className={css.actionButton}
            disabled={index === 0}
            onClick={() => onReorder(photoId, index - 1)}
          >
            <span aria-hidden="true">‹ </span>
            <FormattedMessage id="HeroDrop.ai.photos.earlier" />
          </button>
          <button
            type="button"
            className={css.actionButton}
            disabled={index >= count - 1}
            onClick={() => onReorder(photoId, index + 1)}
          >
            <FormattedMessage id="HeroDrop.ai.photos.later" />
            <span aria-hidden="true"> ›</span>
          </button>
        </>
      ) : null}
      <MoveSelect
        id={`capeswap-move-${photoId}`}
        labelId="HeroDrop.ai.photos.moveTo"
        photoIds={[photoId]}
        board={board}
        drafts={drafts}
        exclude={place}
        includeUnsorted={inDraft}
        onMove={onMove}
      />
      {inDraft ? (
        <button
          type="button"
          className={css.actionButton}
          onClick={() => onMove([photoId], UNSORTED)}
        >
          <FormattedMessage id="HeroDrop.ai.photos.backToUnsorted" />
        </button>
      ) : (
        <button type="button" className={css.actionButton} onClick={() => onRemove([photoId])}>
          <FormattedMessage id="HeroDrop.ai.photos.delete" />
        </button>
      )}
    </div>
  );
};

/**
 * One photo on the board: a button that selects it, and that can be dragged.
 */
const Thumb = props => {
  const {
    photoId,
    photo,
    label,
    isMain,
    selected,
    failed,
    dropBefore,
    onSelect,
    onDragPhotos,
    onDragEnd,
    dropProps,
  } = props;
  return (
    <li className={classNames(css.thumbItem, { [css.dropBefore]: dropBefore })} {...dropProps}>
      <button
        type="button"
        className={classNames(css.thumb, { [css.thumbSelected]: selected })}
        aria-pressed={selected}
        aria-label={label}
        title={photo?.name}
        draggable
        onDragStart={e => {
          e.dataTransfer.effectAllowed = 'move';
          // Firefox starts a drag only when something is set
          e.dataTransfer.setData('text/plain', photoId);
          onDragPhotos([photoId]);
        }}
        onDragEnd={onDragEnd}
        onClick={() => onSelect(selected ? null : photoId)}
      >
        {photo?.thumbUrl ? (
          <img src={photo.thumbUrl} alt="" className={css.thumbImage} draggable={false} />
        ) : (
          <span className={css.thumbBlank} aria-hidden="true">
            ?
          </span>
        )}
        {isMain ? (
          <span className={css.mainTag}>
            <FormattedMessage id="HeroDrop.ai.photos.mainTag" />
          </span>
        ) : null}
        {failed ? (
          <span className={css.failedTag}>
            <FormattedMessage id="HeroDrop.ai.photos.failedTag" />
          </span>
        ) : null}
      </button>
    </li>
  );
};

/**
 * Where drops land: a draft (at the end, or before a photo) or Unsorted. Kept here, as it is
 * only how the board looks while something is dragged.
 */
const useDropTargets = (onDrop, onDragEnd) => {
  const [over, setOver] = useState(null); // { target, index }
  const propsFor = (target, index) => ({
    onDragOver: e => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (!over || over.target !== target || over.index !== index) {
        setOver({ target, index });
      }
    },
    onDragLeave: e => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setOver(prev => (prev && prev.target === target && prev.index === index ? null : prev));
      }
    },
    onDrop: e => {
      e.preventDefault();
      e.stopPropagation();
      setOver(null);
      onDrop(target, index);
    },
  });
  const end = () => {
    setOver(null);
    onDragEnd();
  };
  return { over, propsFor, end };
};

const SURE_IDS = {
  name: 'HeroDrop.ai.photos.how.name',
  group: 'HeroDrop.ai.photos.how.group',
  'ai-high': 'HeroDrop.ai.photos.how.aiHigh',
  'ai-medium': 'HeroDrop.ai.photos.how.aiMedium',
  hand: 'HeroDrop.ai.photos.how.hand',
};

/**
 * The board: Unsorted, then each draft with its photos, then the drafts with none.
 */
const Board = props => {
  const {
    board,
    photos,
    drafts,
    groupOf,
    selectedId,
    failedIds = [],
    onSelect,
    onMove,
    onReorder,
    onRemove,
    onDragPhotos,
    onDropOn,
    onDragEnd,
  } = props;
  const intl = useIntl();
  const { over, propsFor, end } = useDropTargets(onDropOn, onDragEnd);
  const clusters = unsortedClusters(board.unsorted, groupOf);
  const withPhotos = board.order.filter(d => board.drafts[d].length > 0);
  const empty = board.order.filter(d => board.drafts[d].length === 0);
  const selectedPlace = selectedId
    ? board.unsorted.includes(selectedId)
      ? UNSORTED
      : board.order.find(d => board.drafts[d].includes(selectedId))
    : null;
  const isOver = (target, index) =>
    !!over && over.target === target && (index === undefined || over.index === index);

  const thumbFor = (photoId, place, index, count, title) => (
    <Thumb
      key={photoId}
      photoId={photoId}
      photo={photos[photoId]}
      label={
        place === UNSORTED
          ? intl.formatMessage(
              { id: 'HeroDrop.ai.photos.unsortedPhotoLabel' },
              { number: index + 1, count }
            )
          : intl.formatMessage(
              { id: 'HeroDrop.ai.photos.photoLabel' },
              { number: index + 1, count, title: shortTitle(title) }
            )
      }
      isMain={place !== UNSORTED && index === 0}
      selected={selectedId === photoId}
      failed={failedIds.includes(photoId)}
      dropBefore={place !== UNSORTED && isOver(place, index)}
      onSelect={onSelect}
      onDragPhotos={onDragPhotos}
      onDragEnd={end}
      dropProps={place !== UNSORTED ? propsFor(place, index) : {}}
    />
  );

  const actionsFor = place => {
    if (!selectedId || selectedPlace !== place) {
      return null;
    }
    const row = place === UNSORTED ? board.unsorted : board.drafts[place];
    return (
      <PhotoActions
        photoId={selectedId}
        place={place}
        index={row.indexOf(selectedId)}
        count={row.length}
        board={board}
        drafts={drafts}
        onMove={onMove}
        onReorder={onReorder}
        onRemove={onRemove}
      />
    );
  };

  return (
    <div className={css.board}>
      {board.unsorted.length > 0 ? (
        <section
          className={classNames(css.unsorted, { [css.dropActive]: isOver(UNSORTED) })}
          aria-labelledby="capeswap-unsorted-title"
          {...propsFor(UNSORTED)}
        >
          <div className={css.cardHeading}>
            <h3 id="capeswap-unsorted-title" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.ai.photos.unsortedTitle" />
            </h3>
            <span className={css.count}>
              <FormattedMessage
                id="HeroDrop.ai.photos.photoCount"
                values={{ count: board.unsorted.length }}
              />
            </span>
          </div>
          <p className={css.cardText}>
            <FormattedMessage id="HeroDrop.ai.photos.unsortedIntro" />
          </p>
          <ul className={css.clusters}>
            {clusters.map(cluster => {
              const first = board.photos[cluster.photoIds[0]] || {};
              const hint = first.hint && drafts[first.hint] ? first.hint : null;
              const together = cluster.photoIds.length > 1;
              return (
                <li key={`${cluster.group}-${cluster.photoIds[0]}`} className={css.cluster}>
                  {together ? (
                    <p className={css.clusterLabel}>
                      <FormattedMessage id="HeroDrop.ai.photos.takenTogether" />
                    </p>
                  ) : null}
                  <ul className={css.thumbs}>
                    {cluster.photoIds.map(photoId =>
                      thumbFor(
                        photoId,
                        UNSORTED,
                        board.unsorted.indexOf(photoId),
                        board.unsorted.length
                      )
                    )}
                  </ul>
                  {GROUP_NOTES.includes(first.note) ? (
                    <p className={css.clusterNote}>
                      <FormattedMessage id={`HeroDrop.ai.photos.note.${first.note}`} />
                    </p>
                  ) : null}
                  {hint ? (
                    <p className={css.hint}>
                      <span>
                        <FormattedMessage
                          id="HeroDrop.ai.photos.mightBe"
                          values={{ title: shortTitle(drafts[hint].title) }}
                        />
                      </span>
                      <button
                        type="button"
                        className={css.linkButton}
                        onClick={() => onMove(cluster.photoIds, hint)}
                      >
                        <FormattedMessage id="HeroDrop.ai.photos.moveThere" />
                      </button>
                    </p>
                  ) : null}
                  {together ? (
                    <div className={css.clusterActions}>
                      <MoveSelect
                        id={`capeswap-move-group-${cluster.photoIds[0]}`}
                        labelId="HeroDrop.ai.photos.moveThese"
                        photoIds={cluster.photoIds}
                        board={board}
                        drafts={drafts}
                        exclude={UNSORTED}
                        onMove={onMove}
                      />
                      <button
                        type="button"
                        className={css.actionButton}
                        onClick={() => onRemove(cluster.photoIds)}
                      >
                        <FormattedMessage id="HeroDrop.ai.photos.deleteThese" />
                      </button>
                    </div>
                  ) : null}
                  {cluster.photoIds.includes(selectedId) ? actionsFor(UNSORTED) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {withPhotos.length > 0 ? (
        <ul className={css.draftCards}>
          {withPhotos.map(draftId => {
            const draft = drafts[draftId] || {};
            const row = board.drafts[draftId];
            const sure = draftSureness(board, draftId);
            return (
              <li
                key={draftId}
                className={classNames(css.draftCard, {
                  [css.dropActive]: isOver(draftId, row.length),
                })}
                {...propsFor(draftId, row.length)}
              >
                <div className={css.cardHeading}>
                  <h3 className={css.cardTitle}>{draft.title}</h3>
                  {sure ? (
                    <span
                      className={classNames(css.sure, {
                        [css.sureCheck]: sure === 'ai-medium' || sure === 'group',
                      })}
                    >
                      <FormattedMessage id={SURE_IDS[sure]} />
                    </span>
                  ) : null}
                </div>
                {draft.photoCount > 0 ? (
                  <p className={css.cardText}>
                    <FormattedMessage
                      id="HeroDrop.ai.photos.alreadyHas"
                      values={{ count: draft.photoCount }}
                    />
                  </p>
                ) : null}
                <ul className={css.thumbs}>
                  {row.map((photoId, index) =>
                    thumbFor(photoId, draftId, index, row.length, draft.title)
                  )}
                </ul>
                {actionsFor(draftId)}
              </li>
            );
          })}
        </ul>
      ) : null}

      {empty.length > 0 ? (
        <details className={css.emptyDrafts}>
          <summary className={css.emptySummary}>
            <FormattedMessage
              id="HeroDrop.ai.photos.emptyDrafts"
              values={{ count: empty.length }}
            />
          </summary>
          <ul className={css.emptyList}>
            {empty.map(draftId => (
              <li
                key={draftId}
                className={classNames(css.emptyRow, { [css.dropActive]: isOver(draftId) })}
                {...propsFor(draftId, 0)}
              >
                <span className={css.emptyTitle}>{drafts[draftId]?.title}</span>
                {selectedId ? (
                  <button
                    type="button"
                    className={css.linkButton}
                    onClick={() => onMove([selectedId], draftId)}
                  >
                    <FormattedMessage id="HeroDrop.ai.photos.moveHere" />
                  </button>
                ) : (
                  <span className={css.dropHint}>
                    <FormattedMessage id="HeroDrop.ai.photos.dropHere" />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
};

/**
 * "Looks right, add photos", with the counts and why the AI did not sort, if it didn't.
 */
const Summary = props => {
  const { board, aiNote, onAdd, onStartOver, bottom } = props;
  const { placed, drafts, unsorted } = boardCounts(board);
  return (
    <div className={classNames(css.summary, { [css.summaryBottom]: bottom })}>
      {bottom ? null : (
        <>
          <p className={css.summaryText}>
            <FormattedMessage id="HeroDrop.ai.photos.summaryPlaced" values={{ placed, drafts }} />{' '}
            <FormattedMessage
              id="HeroDrop.ai.photos.summaryUnsorted"
              values={{ count: unsorted }}
            />
          </p>
          {aiNote ? (
            <p className={pageCss.notice}>
              <FormattedMessage id={`HeroDrop.ai.photos.aiNote.${aiNote}`} />
            </p>
          ) : null}
        </>
      )}
      <div className={css.summaryButtons}>
        <button
          type="button"
          className={pageCss.startButton}
          disabled={placed === 0}
          onClick={onAdd}
        >
          <FormattedMessage id="HeroDrop.ai.photos.add" />
        </button>
        {bottom ? null : (
          <button type="button" className={pageCss.secondaryButton} onClick={onStartOver}>
            <FormattedMessage id="HeroDrop.ai.photos.startOver" />
          </button>
        )}
      </div>
      <p className={pageCss.footnote}>
        <FormattedMessage id="HeroDrop.ai.photos.addFootnote" />
      </p>
    </div>
  );
};

/**
 * The box to drop photos or a folder into, and the buttons to choose them.
 */
const Pick = props => {
  const { aiOn, pickNote, onPickFiles, onPickDropped } = props;
  const [dragging, setDragging] = useState(false);
  const pick = e => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length) {
      onPickFiles(files);
    }
  };
  return (
    <div className={css.pickGrid}>
      <div className={pageCss.uploadCard}>
        <div
          className={classNames(css.dropZone, { [css.dropZoneActive]: dragging })}
          onDragOver={e => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setDragging(true);
          }}
          onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              setDragging(false);
            }
          }}
          onDrop={e => {
            e.preventDefault();
            setDragging(false);
            onPickDropped(e.dataTransfer);
          }}
        >
          <span className={pageCss.plus} aria-hidden="true">
            +
          </span>
          <span className={pageCss.dropText}>
            <FormattedMessage id="HeroDrop.ai.photos.drop" />
          </span>
          <span className={pageCss.dropHint}>
            <FormattedMessage id="HeroDrop.ai.photos.dropHint" />
          </span>
          <div className={css.pickButtons}>
            <input
              id="capeswap-photo-files"
              className={css.hiddenInput}
              type="file"
              accept={ACCEPT}
              multiple
              onChange={pick}
            />
            <label htmlFor="capeswap-photo-files" className={css.pickButton}>
              <FormattedMessage id="HeroDrop.ai.photos.choosePhotos" />
            </label>
            <input
              id="capeswap-photo-folder"
              className={classNames(css.hiddenInput, css.folderInput)}
              type="file"
              multiple
              webkitdirectory=""
              directory=""
              onChange={pick}
            />
            <label
              htmlFor="capeswap-photo-folder"
              className={classNames(css.pickButton, css.folderButton)}
            >
              <FormattedMessage id="HeroDrop.ai.photos.chooseFolder" />
            </label>
          </div>
        </div>
        {pickNote ? (
          <p className={pageCss.pickError} role="alert">
            <FormattedMessage id={pickNote.id} values={pickNote.values} />
          </p>
        ) : null}
      </div>
      <section className={pageCss.privacy}>
        <h3 className={pageCss.boxTitle}>
          <FormattedMessage id="HeroDrop.ai.photos.privacyTitle" />
        </h3>
        <ul className={pageCss.list}>
          <li>
            <FormattedMessage id="HeroDrop.ai.photos.privacy1" />
          </li>
          <li>
            <FormattedMessage id="HeroDrop.ai.photos.privacy2" />
          </li>
          <li>
            <FormattedMessage
              id={aiOn ? 'HeroDrop.ai.photos.privacy3Ai' : 'HeroDrop.ai.photos.privacy3Off'}
            />
          </li>
          <li>
            <FormattedMessage id="HeroDrop.ai.photos.privacy4" />
          </li>
        </ul>
        <p className={pageCss.limits}>
          <FormattedMessage
            id={aiOn ? 'HeroDrop.ai.photos.limits' : 'HeroDrop.ai.photos.limitsOff'}
          />
        </p>
      </section>
    </div>
  );
};

/**
 * After "Looks right, add photos": what was added, and what is still on the board.
 */
const AddResult = props => {
  const { addResult, onRetry } = props;
  const { added = 0, drafts = 0, failed = 0 } = addResult || {};
  return (
    <div className={css.addResult} aria-live="polite">
      {added > 0 ? (
        <p className={pageCss.done}>
          <span className={pageCss.doneTick} aria-hidden="true">
            ✓
          </span>
          <span>
            <FormattedMessage id="HeroDrop.ai.photos.added" values={{ count: added, drafts }} />
          </span>
        </p>
      ) : null}
      {failed > 0 ? (
        <div className={pageCss.errorBox} role="alert">
          <p className={pageCss.errorText}>
            <FormattedMessage id="HeroDrop.ai.photos.addFailed" values={{ count: failed }} />
          </p>
          <button type="button" className={pageCss.secondaryButton} onClick={onRetry}>
            <FormattedMessage id="HeroDrop.ai.import.tryAgain" />
          </button>
        </div>
      ) : null}
    </div>
  );
};

/**
 * Add all your photos at once: everything in the photo area of the eBay import page. Only shows
 * what it is given, so the style guide can show each step.
 *
 * @param {Object} props
 * @param {'pick'|'reading'|'sorting'|'board'|'adding'} props.phase
 * @param {boolean} props.aiOn the AI sorts photos (the server's AI_PHOTO_MATCH_ENABLED)
 * @param {Object?} props.progress { done, total }
 * @param {Object?} props.pickNote { id, values }: a note about the photos chosen
 * @param {Object?} props.board see capeswapPhotoCore.js
 * @param {Object} props.photos photoId => { name, thumbUrl }
 * @param {Object} props.drafts draftId => { title, photoCount }
 * @param {Object} props.groupOf photoId => the group it was taken with
 * @param {string?} props.aiNote why the AI did not sort: 'ai-off', 'ai-limit', 'ai-failed'
 * @param {string?} props.selectedId the selected photo
 * @param {Array<string>} props.failedIds photos that could not be added
 * @param {Object?} props.addResult { added, drafts, failed } after adding
 */
const PhotoSorterView = props => {
  const {
    phase,
    aiOn,
    progress,
    pickNote,
    board,
    photos = {},
    drafts = {},
    groupOf = {},
    aiNote,
    selectedId,
    failedIds = [],
    addResult,
    onPickFiles,
    onPickDropped,
    onSelect,
    onMove,
    onReorder,
    onRemove,
    onDragPhotos,
    onDropOn,
    onDragEnd,
    onAdd,
    onRetry,
    onStartOver,
  } = props;
  const { done = 0, total = 0 } = progress || {};
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const busy = ['reading', 'sorting', 'adding'].includes(phase);
  const progressId =
    phase === 'reading'
      ? 'HeroDrop.ai.photos.reading'
      : phase === 'adding'
      ? 'HeroDrop.ai.photos.adding'
      : total > 0
      ? 'HeroDrop.ai.photos.sorting'
      : 'HeroDrop.ai.photos.sortingStart';

  return (
    <section className={css.root} aria-labelledby="capeswap-photos-title">
      <div className={pageCss.draftsHeading}>
        <h2 id="capeswap-photos-title" className={pageCss.sectionTitle}>
          <FormattedMessage id="HeroDrop.ai.photos.title" />
        </h2>
      </div>
      <p className={pageCss.sectionIntro}>
        <FormattedMessage id="HeroDrop.ai.photos.intro" />
      </p>

      {addResult ? <AddResult addResult={addResult} onRetry={onRetry} /> : null}

      {phase === 'pick' ? (
        <Pick
          aiOn={aiOn}
          pickNote={pickNote}
          onPickFiles={onPickFiles}
          onPickDropped={onPickDropped}
        />
      ) : null}

      {busy ? (
        <div className={pageCss.uploadCard} aria-live="polite">
          <p className={pageCss.working}>
            <Spinner />
            <FormattedMessage id={progressId} values={{ done, total }} />
          </p>
          <div className={pageCss.bar} aria-hidden="true">
            <span className={pageCss.barFill} style={{ width: `${percent}%` }} />
          </div>
          <p className={pageCss.footnote}>
            <FormattedMessage id="HeroDrop.ai.photos.keepOpen" />
          </p>
        </div>
      ) : null}

      {phase === 'board' && board ? (
        <>
          {pickNote ? (
            <p className={pageCss.notice} role="status">
              <FormattedMessage id={pickNote.id} values={pickNote.values} />
            </p>
          ) : null}
          <Summary board={board} aiNote={aiNote} onAdd={onAdd} onStartOver={onStartOver} />
          <Board
            board={board}
            photos={photos}
            drafts={drafts}
            groupOf={groupOf}
            selectedId={selectedId}
            failedIds={failedIds}
            onSelect={onSelect}
            onMove={onMove}
            onReorder={onReorder}
            onRemove={onRemove}
            onDragPhotos={onDragPhotos}
            onDropOn={onDropOn}
            onDragEnd={onDragEnd}
          />
          {boardCounts(board).placed > 0 ? (
            <Summary board={board} onAdd={onAdd} onStartOver={onStartOver} bottom />
          ) : null}
        </>
      ) : null}
    </section>
  );
};

export default PhotoSorterView;
