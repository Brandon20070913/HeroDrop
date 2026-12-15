import React from 'react';

import { FormattedMessage } from '../../../../util/reactIntl';

// The photo form's own styles (see PhotoSlots.js: a new style file here breaks the build)
import css from './EditListingPhotosForm.module.css';

/**
 * CapeSwap new 12, feature 6: "Make cover" and "Rotate" under a photo in the sell form.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isCover the photo is the cover already: no "Make cover"
 * @param {Function} props.onMakeCover
 * @param {Function} props.onTurn turns the photo a quarter to the right
 * @param {boolean} props.disabled while a photo uploads or turns
 * @param {string} props.which read aloud after each button, e.g. "Image 2 of 5"
 * @returns {JSX.Element}
 */
const PhotoTools = props => {
  const { isCover, onMakeCover, onTurn, disabled, which } = props;
  const whichPhoto = which ? <span className={css.visuallyHidden}> ({which})</span> : null;
  return (
    <div className={css.photoTools}>
      {isCover ? null : (
        <button
          type="button"
          className={css.slotTextButton}
          onClick={onMakeCover}
          disabled={disabled}
        >
          <FormattedMessage id="HeroDrop.new12.photoTools.makeCover" />
          {whichPhoto}
        </button>
      )}
      <button type="button" className={css.slotTextButton} onClick={onTurn} disabled={disabled}>
        <FormattedMessage id="HeroDrop.new12.photoTools.rotate" />
        {whichPhoto}
      </button>
    </div>
  );
};

export default PhotoTools;
