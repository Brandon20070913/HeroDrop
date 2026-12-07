import React, { useEffect, useRef, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../../util/capeswapOneTap';
import { MAX_ALT_TEXT, savedAltTexts } from '../../../../util/capeswapAltTextCore';
import { AspectRatioWrapper, ResponsiveImage } from '../../../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  styles,
} from '../../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './PhotoDescriptions.module.css';

const PATH = '/api/ai/alt-text';

/**
 * The listing's saved photos (not the ones still uploading): [{ id, image }]
 */
const savedPhotos = listing =>
  (listing?.images || [])
    .filter(image => image?.id?.uuid && image?.attributes?.variants)
    .map(image => ({ id: image.id.uuid, image }));

/**
 * CapeSwap feature 18, Photo descriptions, in the photos step: a short description of each
 * saved photo (at most 125 characters), used as the photo's alt text on the listing page and
 * on listing cards.
 *
 * The AI writes the missing ones when the seller saves photos (for a new listing, the editor
 * asks right after the photos are saved; for a listing being edited, this box asks). The seller
 * can change or clear any of them and save. Nothing is shown while the switch
 * (AI_ALT_TEXT_ENABLED) is off.
 *
 * @param {Object} props
 * @param {Object} props.listing the listing being edited
 * @param {boolean} props.writeMissing ask the AI for the missing ones when photos are saved
 * @param {string} props.variantPrefix the thumbnail variant (listing image config)
 * @param {Function} props.onSaved () => void, to load the listing again
 */
const PhotoDescriptions = ({ listing, writeMissing, variantPrefix = 'listing-card', onSaved }) => {
  const intl = useIntl();
  const photos = savedPhotos(listing);
  const photoIdsKey = photos.map(p => p.id).join(',');
  const saved = savedAltTexts(listing?.attributes?.publicData);
  const savedKey = JSON.stringify(saved);
  const missingCount = photos.filter(p => saved[p.id] === undefined).length;

  const [texts, setTexts] = useState(saved);
  const [dirty, setDirty] = useState(false);
  const [state, setState] = useState({ status: 'idle' });
  const asked = useRef({});

  // A fresh copy of the listing brings its saved descriptions, unless the seller is typing
  useEffect(() => {
    if (!dirty) {
      setTexts(JSON.parse(savedKey));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const write = () => {
    setState({ status: 'writing' });
    postJson(PATH, { listingId: listing.id.uuid }).then(data => {
      if (data && data.ok) {
        setTexts(current => (dirty ? { ...data.descriptions, ...current } : data.descriptions));
        setState({ status: 'written', count: data.written || 0 });
        if (onSaved) {
          onSaved();
        }
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  // Photos saved without a description: the AI writes them, once per set of photos
  useEffect(() => {
    if (writeMissing && listing?.id && missingCount > 0 && !asked.current[photoIdsKey]) {
      asked.current[photoIdsKey] = true;
      write();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writeMissing, photoIdsKey, missingCount]);

  const save = () => {
    setState({ status: 'saving' });
    postJson(PATH, { listingId: listing.id.uuid, descriptions: texts }).then(data => {
      if (data && data.ok) {
        setTexts(data.descriptions);
        setDirty(false);
        setState({ status: 'saved' });
        if (onSaved) {
          onSaved();
        }
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  if (!listing?.id || photos.length === 0) {
    return null;
  }
  const busy = state.status === 'writing' || state.status === 'saving';

  return (
    <OneTapCard
      className={css.root}
      title={intl.formatMessage({ id: 'HeroDrop.photoDescriptions.title' })}
      headExtra={
        <AiLabel>
          <FormattedMessage id="HeroDrop.photoDescriptions.aiLabel" />
        </AiLabel>
      }
      intro={intl.formatMessage({ id: 'HeroDrop.photoDescriptions.intro' })}
    >
      <ol className={css.photos}>
        {photos.map((photo, i) => {
          const inputId = `capeswapPhotoDescription${i + 1}`;
          const value = texts[photo.id] || '';
          const variants = Object.keys(photo.image.attributes.variants).filter(k =>
            k.startsWith(variantPrefix)
          );
          return (
            <li key={photo.id} className={css.photo}>
              <div className={css.thumb}>
                <AspectRatioWrapper width={1} height={1}>
                  <ResponsiveImage
                    rootClassName={css.thumbImage}
                    image={photo.image}
                    alt=""
                    variants={variants}
                    sizes="64px"
                  />
                </AspectRatioWrapper>
              </div>
              <div className={css.field}>
                <label className={styles.fieldLabel} htmlFor={inputId}>
                  <FormattedMessage
                    id="HeroDrop.photoDescriptions.photoLabel"
                    values={{ number: i + 1 }}
                  />
                </label>
                <input
                  id={inputId}
                  className={styles.textInput}
                  type="text"
                  maxLength={MAX_ALT_TEXT}
                  value={value}
                  placeholder={intl.formatMessage({
                    id: 'HeroDrop.photoDescriptions.placeholder',
                  })}
                  onChange={e => {
                    const next = e.target.value;
                    setTexts(current => ({ ...current, [photo.id]: next }));
                    setDirty(true);
                    setState({ status: 'idle' });
                  }}
                />
                <p className={css.count}>
                  <FormattedMessage
                    id="HeroDrop.photoDescriptions.count"
                    values={{ count: value.length, max: MAX_ALT_TEXT }}
                  />
                </p>
              </div>
            </li>
          );
        })}
      </ol>

      <Actions>
        <PillButton onClick={save} disabled={busy || !dirty}>
          <FormattedMessage
            id={
              state.status === 'saving'
                ? 'HeroDrop.photoDescriptions.saving'
                : 'HeroDrop.photoDescriptions.save'
            }
          />
        </PillButton>
        {missingCount > 0 ? (
          <PillButton variant="secondary" onClick={write} disabled={busy}>
            <FormattedMessage
              id={
                state.status === 'writing'
                  ? 'HeroDrop.photoDescriptions.writing'
                  : 'HeroDrop.photoDescriptions.write'
              }
            />
          </PillButton>
        ) : null}
      </Actions>

      {state.status === 'saved' ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.photoDescriptions.saved" />
        </StatusLine>
      ) : null}
      {state.status === 'written' ? (
        <StatusLine>
          <FormattedMessage
            id={
              state.count > 0
                ? 'HeroDrop.photoDescriptions.written'
                : 'HeroDrop.photoDescriptions.noneWritten'
            }
            values={{ count: state.count }}
          />
        </StatusLine>
      ) : null}
      {state.status === 'error' ? (
        <StatusLine error>
          <FormattedMessage id={oneTapErrorId(state.error)} />{' '}
          <FormattedMessage id="HeroDrop.photoDescriptions.writeYourself" />
        </StatusLine>
      ) : null}
    </OneTapCard>
  );
};

export default PhotoDescriptions;
