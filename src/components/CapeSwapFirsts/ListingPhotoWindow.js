import React from 'react';

import Modal from '../Modal/Modal';
import ResponsiveImage from '../ResponsiveImage/ResponsiveImage';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap 20 Firsts: one listing photo, large, in a window with a title and a line of text.
 * Used where a chip or a line "jumps to that photo" (the sticker close-up, a photo added on
 * request).
 *
 * @component
 * @param {Object} props
 * @param {string} props.id the window's id (unique on the page)
 * @param {Object?} props.image the listing image to show; the window is closed while null
 * @param {ReactNode} props.title
 * @param {ReactNode?} props.text
 * @param {string} props.alt the photo's text for screen readers
 * @param {Function} props.onClose
 * @param {Function} props.onManageDisableScrolling
 * @returns {JSX.Element}
 */
const ListingPhotoWindow = props => {
  const { id, image, title, text, alt, onClose, onManageDisableScrolling } = props;
  return (
    <Modal
      id={id}
      isOpen={!!image}
      onClose={onClose}
      onManageDisableScrolling={onManageDisableScrolling}
      usePortal
    >
      {image ? (
        <div className={css.flawWindow}>
          <h2 className={css.flawWindowTitle}>{title}</h2>
          {text ? <p className={css.flawWindowText}>{text}</p> : null}
          <div className={css.flawPhoto}>
            <ResponsiveImage
              rootClassName={css.flawPhotoImage}
              image={image}
              variants={['scaled-large', 'scaled-xlarge']}
              sizes="(max-width: 767px) 100vw, 640px"
              alt={alt}
            />
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

export default ListingPhotoWindow;
