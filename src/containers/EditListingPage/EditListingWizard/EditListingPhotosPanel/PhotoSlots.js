import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';
import { AspectRatioWrapper } from '../../../../components';

import ListingImage from './ListingImage';
// The photo form's own styles: a new style file here would be loaded in a different order by
// the style guide and the sell form, which breaks the build.
import css from './EditListingPhotosForm.module.css';

const slotName = (intl, slotId) => intl.formatMessage({ id: `HeroDrop.photoSlots.${slotId}.name` });

const IconCheck = () => (
  <svg
    className={css.slotCheck}
    width="16"
    height="16"
    viewBox="0 0 16 16"
    fill="none"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="3,8.5 6.5,12 13,4.5" />
  </svg>
);

/**
 * An empty slot: a dashed box that opens the file picker.
 */
const AddToSlot = props => {
  const { slotId, name, onAdd, disabled, aspectWidth, aspectHeight, intl } = props;
  const inputId = `capeswapPhotoSlot-${slotId}`;
  return (
    <div className={css.slotAdd}>
      <AspectRatioWrapper width={aspectWidth} height={aspectHeight}>
        <input
          id={inputId}
          className={css.addImageInput}
          type="file"
          accept="image/*"
          disabled={disabled}
          onChange={e => {
            const file = e.target.files && e.target.files[0];
            // The same file can be picked again after a failed upload
            e.target.value = '';
            if (file) {
              onAdd(slotId, file);
            }
          }}
        />
        <label
          htmlFor={inputId}
          className={classNames(css.slotAddLabel, { [css.slotAddDisabled]: disabled })}
          aria-label={intl.formatMessage({ id: 'HeroDrop.photoSlots.addLabel' }, { slot: name })}
        >
          <span className={css.slotPlus} aria-hidden="true">
            +
          </span>
          <span aria-hidden="true">
            <FormattedMessage id="HeroDrop.photoSlots.add" />
          </span>
        </label>
      </AspectRatioWrapper>
    </div>
  );
};

/**
 * CapeSwap trust rebuild (4-3): the required photo slots at the top of the photo step.
 *
 * One tile per slot, in order. An empty slot is a dashed box with "+ Add"; a filled one shows
 * the photo with a check by its name, a remove button and "Move to more photos". A slot the
 * seller may not be able to photograph (a comic sealed in a grading case) has a
 * "Can't take this photo" tick.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.slots [{ id, canSkip }] from photoSlotsFor
 * @param {Object} props.filled { <slot ID>: image } from slotImages
 * @param {Array<string>} props.skipped slot IDs ticked "Can't take this photo"
 * @param {Function} props.onAdd (slotId, file) => void
 * @param {Function} props.onRemove (slotId) => void, removes the photo
 * @param {Function} props.onMoveOut (slotId) => void, keeps the photo as an extra one
 * @param {Function} props.onToggleSkip (slotId, isSkipped) => void
 * @param {boolean} props.addDisabled true while a photo uploads or at the photo limit
 * @param {Object} props.intl
 * @param {number} props.aspectWidth
 * @param {number} props.aspectHeight
 * @param {string} props.variantPrefix
 * @param {Object?} props.coverImage CapeSwap new 12 (6): the cover the seller picked
 * @param {Function?} props.renderTools CapeSwap new 12 (6): (slotId, image, slotName) => the
 *   "Make cover" and "Rotate" buttons under a filled slot
 * @returns {JSX.Element}
 */
const PhotoSlots = props => {
  const {
    slots,
    filled,
    skipped,
    onAdd,
    onRemove,
    onMoveOut,
    onToggleSkip,
    addDisabled,
    intl,
    aspectWidth,
    aspectHeight,
    variantPrefix,
    coverImage = null,
    renderTools = null,
  } = props;
  const firstFilled = slots.find(slot => filled[slot.id]);

  return (
    <ul className={css.slotGrid}>
      {slots.map(slot => {
        const image = filled[slot.id];
        const name = slotName(intl, slot.id);
        const isSkipped = !image && slot.canSkip && skipped.includes(slot.id);
        const skipId = `capeswapPhotoSlotSkip-${slot.id}`;
        return (
          <li
            key={slot.id}
            className={classNames(css.slot, {
              [css.slotFilled]: !!image,
              [css.slotSkipped]: isSkipped,
            })}
          >
            {image ? (
              <ListingImage
                image={image}
                className={css.thumbnail}
                savedImageAltText={name}
                onRemoveImage={() => onRemove(slot.id)}
                hideMoveControls
                isCoverImage={coverImage ? image === coverImage : firstFilled === slot}
                currentPositionMessage={intl.formatMessage(
                  { id: 'HeroDrop.photoSlots.position' },
                  { slot: name }
                )}
                aspectWidth={aspectWidth}
                aspectHeight={aspectHeight}
                variantPrefix={variantPrefix}
              />
            ) : isSkipped ? (
              <div className={css.slotSkippedBox}>
                <AspectRatioWrapper width={aspectWidth} height={aspectHeight}>
                  <span className={css.slotSkippedText}>
                    <FormattedMessage id="HeroDrop.photoSlots.notShown" />
                  </span>
                </AspectRatioWrapper>
              </div>
            ) : (
              <AddToSlot
                slotId={slot.id}
                name={name}
                onAdd={onAdd}
                disabled={addDisabled}
                aspectWidth={aspectWidth}
                aspectHeight={aspectHeight}
                intl={intl}
              />
            )}

            <p className={css.slotName}>
              {image ? <IconCheck /> : null}
              <span>{name}</span>
              {image ? (
                <span className={css.visuallyHidden}>
                  <FormattedMessage id="HeroDrop.photoSlots.added" />
                </span>
              ) : null}
            </p>

            {image ? (
              <button
                type="button"
                className={css.slotTextButton}
                onClick={() => onMoveOut(slot.id)}
              >
                <FormattedMessage id="HeroDrop.photoSlots.moveOut" />
                <span className={css.visuallyHidden}> ({name})</span>
              </button>
            ) : null}

            {image && renderTools ? renderTools(slot.id, image, name) : null}

            {!image && slot.canSkip ? (
              <div className={css.slotSkip}>
                <input
                  id={skipId}
                  type="checkbox"
                  className={css.slotSkipBox}
                  checked={isSkipped}
                  onChange={e => onToggleSkip(slot.id, e.target.checked)}
                />
                <label htmlFor={skipId} className={css.slotSkipLabel}>
                  <FormattedMessage id={`HeroDrop.photoSlots.${slot.id}.cantTake`} />
                </label>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};

export default PhotoSlots;
