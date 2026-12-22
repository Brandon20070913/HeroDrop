import React, { useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { cleanPhotoForUpload } from '../../../../util/capeswapPhotos';
import { ResponsiveImage } from '../../../../components';
import { listingImageApiId, listingImageIdString } from '../../EditListingPage.shared';

import css from './EditListingProtectionPanel.module.css';

export const imageIdOf = image => listingImageIdString(listingImageApiId(image));

/**
 * One needed close-up: the seller points at a photo that is already on the listing, or takes a
 * new one, which joins the listing's photos.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id for the controls
 * @param {string} props.label what the photo has to show
 * @param {string} props.hint
 * @param {Array<Object>} props.images the listing's photos
 * @param {string|null} props.value the picked photo's id
 * @param {Function} props.onChange (id) => void
 * @param {Function} props.onImageUpload
 * @param {Object} props.listingImageConfig
 * @param {Function} props.onBusy (true|false) while a photo uploads
 * @param {string?} props.error the message to show
 */
const ListingPhotoPick = props => {
  const {
    id,
    label,
    hint,
    images,
    value,
    onChange,
    onImageUpload,
    listingImageConfig,
    onBusy,
    error,
  } = props;
  const intl = useIntl();
  const [upload, setUpload] = useState('idle');
  const variantPrefix = listingImageConfig?.variantPrefix || 'listing-card';

  const onFile = async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || typeof onImageUpload !== 'function') {
      return;
    }
    setUpload('uploading');
    onBusy(true);
    try {
      const clean = await cleanPhotoForUpload(file, images.length + 1);
      const result = await onImageUpload(
        { id: `${id}_${Date.now()}`, file: clean },
        listingImageConfig
      );
      const newId = imageIdOf(result?.data);
      if (!newId) {
        throw new Error('no-image');
      }
      onChange(newId);
      setUpload('idle');
    } catch (err) {
      setUpload('failed');
    }
    onBusy(false);
  };

  const errorId = `${id}-error`;
  return (
    <div role="group" aria-label={label} aria-describedby={error ? errorId : undefined}>
      <p className={css.subTitle}>{label}</p>
      <p className={css.hint}>{hint}</p>
      <div className={css.thumbs}>
        {images.map((image, i) => {
          const imageId = imageIdOf(image);
          const picked = imageId === value;
          const variants = image?.attributes?.variants || {};
          const names = Object.keys(variants).filter(name => name.startsWith(variantPrefix));
          const alt = intl.formatMessage(
            { id: 'HeroDrop.protection.photoNumber' },
            { number: i + 1 }
          );
          return (
            <label key={imageId || i} className={classNames(css.thumb, { [css.thumbOn]: picked })}>
              <input
                className={css.hiddenInput}
                type="radio"
                name={id}
                value={imageId || ''}
                checked={picked}
                onChange={() => onChange(imageId)}
              />
              {names.length > 0 ? (
                <ResponsiveImage
                  rootClassName={css.thumbImage}
                  image={image}
                  variants={names}
                  alt={alt}
                  sizes="76px"
                />
              ) : (
                <span className={css.thumbEmpty} role="img" aria-label={alt} />
              )}
              {picked ? (
                <span className={css.thumbTick} aria-hidden="true">
                  ✓
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      <div>
        <input
          id={`${id}-file`}
          className={css.hiddenInput}
          type="file"
          accept="image/*"
          onChange={onFile}
          disabled={upload === 'uploading'}
        />
        <label htmlFor={`${id}-file`} className={css.addPhoto}>
          <FormattedMessage id="HeroDrop.protection.addPhoto" />
        </label>
      </div>
      {upload === 'uploading' ? (
        <p className={css.hint} role="status">
          <FormattedMessage id="HeroDrop.protection.uploading" />
        </p>
      ) : null}
      {upload === 'failed' ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.protection.uploadFailed" />
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={css.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
};

export default ListingPhotoPick;
