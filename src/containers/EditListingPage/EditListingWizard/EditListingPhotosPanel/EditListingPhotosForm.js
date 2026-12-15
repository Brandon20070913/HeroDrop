import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ARRAY_ERROR } from 'final-form';
import { Form as FinalForm, Field } from 'react-final-form';
import arrayMutators from 'final-form-arrays';
import { FieldArray } from 'react-final-form-arrays';
import isEqual from 'lodash/isEqual';
import classNames from 'classnames';
import loadable from '@loadable/component';
import { useDispatch } from 'react-redux';

// Import configs and util modules
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { propTypes } from '../../../../util/types';
import { nonEmptyArray, composeValidators } from '../../../../util/validators';
import { isUploadImageOverLimitError } from '../../../../util/errors';
import { listingImageIdentifierStrings } from '../../EditListingPage.shared';

// Import shared components
import { Button, Form, AspectRatioWrapper, NamedLink } from '../../../../components';

// Import modules from this directory
import ListingImage from './ListingImage';
import css from './EditListingPhotosForm.module.css';
// CapeSwap trust rebuild (4-3): required photo slots
import PhotoSlots from './PhotoSlots';
import { cleanPhotoForUpload, turnPhotoRight } from '../../../../util/capeswapPhotos';
import {
  imageIdsOf,
  missingPhotoSlots,
  savedImageIdOf,
  slotImages,
} from '../../../../util/capeswapPhotoSlots';
// CapeSwap new 12 (6): several photos at once, "Make cover" and "Rotate"
import { useNew12 } from '../../../../util/capeswapNew12';
import { fetchLargePhoto, hasAnyId } from '../../../../util/capeswapPhotoTools';
import PhotoTools from './PhotoTools';

const ACCEPT_IMAGES = 'image/*';

// CapeSwap trust rebuild (4-3): the slot map without any photo in the given slot
const withoutSlot = (slotMap, slotId) =>
  Object.keys(slotMap).reduce(
    (map, id) => (slotMap[id] === slotId ? map : { ...map, [id]: slotMap[id] }),
    {}
  );

// Split out of the main bundle - only fetched once this form actually mounts.
const Sortable = loadable.lib(() => import(/* webpackChunkName: "sortablejs" */ 'sortablejs'));

// Attaches SortableJS to the FieldArray's container and reorders the images
// FieldArray via moveImageRef.current() on drag end
const SortableController = props => {
  const {
    sortableModule,
    containerRef,
    moveImageRef,
    onDragStateChange,
    onChooseStateChange,
  } = props;
  const { default: SortableLib } = sortableModule;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }
    const sortable = SortableLib.create(container, {
      animation: 150,
      delay: 150,
      forceFallback: true,
      handle: '[data-drag-handle]',
      ghostClass: css.sortableGhost,
      chosenClass: css.sortableChosen,
      dragClass: css.sortableDrag,
      delayOnTouchOnly: true,
      onChoose: () => onChooseStateChange(true),
      onUnchoose: () => onChooseStateChange(false),
      onStart: () => onDragStateChange(true),
      onEnd: event => {
        onDragStateChange(false);
        const { oldIndex, newIndex } = event;
        if (oldIndex !== newIndex) {
          moveImageRef.current(oldIndex, newIndex);
        }
      },
    });
    return () => {
      sortable.destroy();
    };
  }, [SortableLib, containerRef, moveImageRef, onDragStateChange, onChooseStateChange]);

  return null;
};

// User friction #39: an iPhone photo (HEIC) that this browser can't open, so it couldn't be
// turned into a JPEG first
const isHeicFile = file =>
  /^image\/hei[cf]/i.test(file?.type || '') || /\.hei[cf]$/i.test(file?.name || '');

const ImageUploadError = props => {
  return props.heicFailed ? (
    <p className={css.error} role="alert">
      <FormattedMessage id="HeroDrop.photos.heicFailed" />
    </p>
  ) : props.uploadOverLimit ? (
    <p className={css.error}>
      <FormattedMessage id="EditListingPhotosForm.imageUploadFailed.uploadOverLimit" />
    </p>
  ) : props.uploadImageError ? (
    <p className={css.error}>
      <FormattedMessage id="EditListingPhotosForm.imageUploadFailed.uploadFailed" />
    </p>
  ) : null;
};

// NOTE: PublishListingError and ShowListingsError are here since Photos panel is the last visible panel
// before creating a new listing. If that order is changed, these should be changed too.
// Create and show listing errors are shown above submit button
const PublishListingError = props => {
  return props.error ? (
    <p className={css.error}>
      <FormattedMessage id="EditListingDeliveryForm.publishListingFailed" />
    </p>
  ) : null;
};

const ShowListingsError = props => {
  return props.error ? (
    <p className={css.error}>
      <FormattedMessage id="EditListingPhotosForm.showListingFailed" />
    </p>
  ) : null;
};

// Field component that uses file-input to allow user to select images.
export const FieldAddImage = props => {
  const {
    formApi,
    onImageUploadHandler,
    aspectWidth = 1,
    aspectHeight = 1,
    className,
    isChoosing,
    // CapeSwap new 12 (6): several photos at once, given to onFilesPicked
    multiple = false,
    onFilesPicked,
    ...rest
  } = props;
  return (
    <Field form={null} {...rest}>
      {fieldprops => {
        const { accept, input, label, disabled: fieldDisabled } = fieldprops;
        const { name, type } = input;
        const onChange = e => {
          if (multiple && onFilesPicked) {
            const files = Array.from(e.target.files || []);
            // The same photos can be picked again after a failed upload
            e.target.value = '';
            if (files.length > 0) {
              formApi.change(`addImage`, files[0]);
              formApi.blur(`addImage`);
              onFilesPicked(files);
            }
            return;
          }
          const file = e.target.files[0];
          formApi.change(`addImage`, file);
          formApi.blur(`addImage`);
          onImageUploadHandler(file);
        };
        const inputProps = {
          accept,
          id: name,
          name,
          onChange,
          type,
          ...(multiple ? { multiple: true } : {}),
        };
        return (
          <div className={classNames(css.addImageWrapper, className)}>
            <AspectRatioWrapper width={aspectWidth} height={aspectHeight}>
              {fieldDisabled ? null : <input {...inputProps} className={css.addImageInput} />}
              <label
                htmlFor={name}
                className={classNames(css.addImage, { [css.grabbingCursor]: isChoosing })}
              >
                {label}
              </label>
            </AspectRatioWrapper>
          </div>
        );
      }}
    </Field>
  );
};

// Component that shows listing images from "images" field array
const FieldListingImage = props => {
  const {
    name,
    index,
    count,
    intl,
    onRemoveImage,
    onMoveImage,
    disableMoveUp,
    disableMoveDown,
    hideMoveControls,
    pendingFocusDirection,
    onFocusRequestHandled,
    isCoverImage,
    isChoosing,
    aspectWidth,
    aspectHeight,
    variantPrefix,
    // CapeSwap trust rebuild (4-3): with photo slots, the extra photos are a list of their own
    position = index,
    moveUpTo = index - 1,
    moveDownTo = index + 1,
  } = props;

  const currentPositionMessage = intl.formatMessage(
    { id: 'ListingImage.screenreader.currentPosition' },
    { index: position + 1, count }
  );

  return (
    <Field name={name}>
      {fieldProps => {
        const { input } = fieldProps;
        const image = input.value;
        return image ? (
          <ListingImage
            image={image}
            key={image?.id?.uuid || image?.id}
            className={css.thumbnail}
            savedImageAltText={intl.formatMessage({
              id: 'EditListingPhotosForm.savedImageAltText',
            })}
            onRemoveImage={() => onRemoveImage(image?.id)}
            onMoveUp={() => onMoveImage(index, moveUpTo)}
            onMoveDown={() => onMoveImage(index, moveDownTo)}
            disableMoveUp={disableMoveUp}
            disableMoveDown={disableMoveDown}
            hideMoveControls={hideMoveControls}
            pendingFocusDirection={pendingFocusDirection}
            onFocusRequestHandled={onFocusRequestHandled}
            isCoverImage={isCoverImage}
            isChoosing={isChoosing}
            currentPositionMessage={currentPositionMessage}
            aspectWidth={aspectWidth}
            aspectHeight={aspectHeight}
            variantPrefix={variantPrefix}
          />
        ) : null;
      }}
    </Field>
  );
};

/**
 * CapeSwap trust rebuild (4-3): "Use as" under an extra photo, to put it in an empty slot
 * (older listings and Snap and list photos come in as extra photos).
 */
const UseAsSlot = props => {
  const { id, emptySlots, onPick, intl, position } = props;
  return (
    <div className={css.useAs}>
      <label htmlFor={id} className={css.visuallyHidden}>
        {intl.formatMessage({ id: 'HeroDrop.photoSlots.useAsLabel' }, { number: position })}
      </label>
      <select
        id={id}
        className={css.useAsSelect}
        value=""
        onChange={e => {
          if (e.target.value) {
            onPick(e.target.value);
          }
        }}
      >
        <option value="">{intl.formatMessage({ id: 'HeroDrop.photoSlots.useAs' })}</option>
        {emptySlots.map(slot => (
          <option key={slot.id} value={slot.id}>
            {intl.formatMessage({ id: `HeroDrop.photoSlots.${slot.id}.name` })}
          </option>
        ))}
      </select>
    </div>
  );
};

/**
 * The EditListingPhotosForm component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {boolean} props.updated - Whether the form is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Object} props.fetchErrors - The fetch errors object
 * @param {propTypes.error} props.fetchErrors.publishListingError - The publish listing error
 * @param {propTypes.error} props.fetchErrors.showListingsError - The show listings error
 * @param {propTypes.error} props.fetchErrors.uploadImageError - The upload image error
 * @param {propTypes.error} props.fetchErrors.updateListingError - The update listing error
 * @param {string} props.saveActionMsg - The save action message
 * @param {Function} props.onSubmit - The submit function
 * @param {Function} props.onImageUpload - The image upload function
 * @param {Function} props.onRemoveImage - The remove image function
 * @param {Object} props.listingImageConfig - The listing image config
 * @param {number} props.listingImageConfig.aspectWidth - The aspect width
 * @param {number} props.listingImageConfig.aspectHeight - The aspect height
 * @param {string} props.listingImageConfig.variantPrefix - The variant prefix
 * @param {Array<Object>} [props.photoSlots] - CapeSwap trust rebuild (4-3): the required photo
 *   slots [{ id, canSkip }]; none = free upload, as before
 * @param {Object} [props.initialSlotMap] - { <image ID>: <slot ID> } saved on the listing
 * @param {Array<string>} [props.initialSkippedSlots] - slots ticked "Can't take this photo"
 * @param {boolean} [props.requireSlots] - true for a listing that is not published yet: the
 *   step can't be saved until every slot is filled
 * @returns {JSX.Element}
 */
export const EditListingPhotosForm = props => {
  // preparing: the photo is being made ready on the device; heicFailed: see isHeicFile
  const [state, setState] = useState({
    imageUploadRequested: false,
    preparing: false,
    heicFailed: false,
  });
  // CapeSwap trust rebuild (4-3): which photo fills which slot, by any of the photo's IDs
  const photoSlots = props.photoSlots || [];
  const hasSlots = photoSlots.length > 0;
  const [slotMap, setSlotMap] = useState(() => props.initialSlotMap || {});
  const [skippedSlots, setSkippedSlots] = useState(() => props.initialSkippedSlots || []);
  const slotStateRef = useRef({ slotMap, skippedSlots });
  slotStateRef.current = { slotMap, skippedSlots };
  const [submittedImages, setSubmittedImages] = useState([]);

  // CapeSwap new 12 (6): photo tools, while their switch is on
  const toolsOn = useNew12('photoTools');
  const dispatch = useDispatch();
  // With photo slots, the slot photos are saved first; the chosen cover goes before them
  const [coverIds, setCoverIds] = useState(() => props.initialCoverIds || null);
  const coverIdsRef = useRef(coverIds);
  coverIdsRef.current = coverIds;
  // A photo being turned: { stage: 'turning'|'uploading'|'placing', oldIds, uploadId }
  const [turn, setTurn] = useState(null);
  // Several photos at once: which one is on its way, and how many didn't fit
  const [batch, setBatch] = useState(null);
  const [leftOut, setLeftOut] = useState(0);
  const [toolError, setToolError] = useState(null);

  // Determins which image (by new index) and direction should get focus after an arrow move.
  const [focusRequest, setFocusRequest] = useState(null);
  const clearFocusRequest = useCallback(() => setFocusRequest(null), []);

  const sortableContainerRef = useRef(null);
  // Always points at the latest move function, so the Sortable instance
  // (created once it mounts) never calls a stale closure.
  const moveImageRef = useRef(() => {});
  // Monitor dragging state to prevent pointer-events on add photo tile
  const [isDragging, setIsDragging] = useState(false);
  // Monitor choosing state to update pointer UI
  const [isChoosing, setIsChoosing] = useState(false);
  // Points at the current FinalForm API so uploads can be synced in from
  // an effect (below), outside of the FinalForm render callback.
  const formApiRef = useRef(null);

  // keepDirtyOnReinitialize freezes images once dirty, so new uploads via
  // initialValues get dropped after a reorder/removal - push them in directly.
  const syncImagesFromProps = useCallback(() => {
    const form = formApiRef.current;
    const propsImages = props.initialValues?.images || [];
    if (!form || propsImages.length === 0) {
      return;
    }
    propsImages.forEach(image => {
      const currentImages = form.getState().values.images || [];
      const ids = listingImageIdentifierStrings(image);
      // Find index of this image in the form's current images if it exists
      const index = currentImages.findIndex(existing =>
        listingImageIdentifierStrings(existing).some(id => ids.includes(id))
      );
      if (index === -1) {
        // New upload, not in the form yet
        form.mutators.push('images', image);
      } else if (!isEqual(currentImages[index], image)) {
        // Already in the form, but stale (e.g. upload just finished)
        form.mutators.update('images', index, image);
      }
    });
  }, [props.initialValues.images]);

  useEffect(() => {
    syncImagesFromProps();
  }, [syncImagesFromProps]);

  const onImageUploadHandler = (file, slotId) => {
    const { listingImageConfig, onImageUpload, maxImages } = props;

    // Guard: if there are more images than the limit, don't allow uploading new images.
    const currentImages = formApiRef.current?.getState()?.values?.images || [];
    const hasImageLimit = typeof maxImages === 'number';
    if (hasImageLimit && currentImages.length >= maxImages) {
      return Promise.resolve();
    }

    if (file) {
      setState({ imageUploadRequested: true, preparing: true, heicFailed: false });
      const uploadId = `${file.name}_${Date.now()}`;
      // CapeSwap trust rebuild (4-3): a photo added to a slot fills that slot
      if (slotId) {
        setSlotMap(current => ({ ...withoutSlot(current, slotId), [uploadId]: slotId }));
      }

      const upload = uploadFile => {
        setState({ imageUploadRequested: true, preparing: false, heicFailed: false });
        return onImageUpload({ id: uploadId, file: uploadFile }, listingImageConfig)
          .then(() => {
            setState({ imageUploadRequested: false, preparing: false, heicFailed: false });
          })
          .catch(() => {
            const heicFailed = isHeicFile(uploadFile);
            setState({ imageUploadRequested: false, preparing: false, heicFailed });
          });
      };
      // User friction #39: as on the other photo steps, the photo is made ready on the device
      // first: a big photo is made smaller, a sideways one is turned the right way up, an iPhone
      // photo (HEIC) becomes a JPEG where the browser can open it, and location and camera
      // details are taken out. If that can't be done, the photo goes up as it is, as before.
      return cleanPhotoForUpload(file, currentImages.length + 1)
        .catch(() => file)
        .then(upload);
    }
    return Promise.resolve();
  };
  const intl = useIntl();

  // CapeSwap new 12 (6): several photos at once, one after another, as many as still fit
  const onFilesPicked = async files => {
    const { maxImages } = props;
    const currentImages = formApiRef.current?.getState()?.values?.images || [];
    const room =
      typeof maxImages === 'number' ? Math.max(0, maxImages - currentImages.length) : files.length;
    const taken = files.slice(0, room);
    setLeftOut(files.length - taken.length);
    setToolError(null);
    for (let i = 0; i < taken.length; i += 1) {
      setBatch({ number: i + 1, total: taken.length });
      // One at a time: the next one is checked against the limit with this one in
      await onImageUploadHandler(taken[i]); // eslint-disable-line no-await-in-loop
    }
    setBatch(null);
  };

  // CapeSwap new 12 (6): turns a photo a quarter to the right. The turned photo is uploaded as
  // a new photo, then takes the old one's place (its slot, its spot, the cover), and the old one
  // is removed. If anything fails, the old photo stays as it was.
  const onTurnPhoto = async image => {
    if (turn || state.imageUploadRequested) {
      return;
    }
    const { listingImageConfig, onImageUpload, listingId } = props;
    const oldIds = imageIdsOf(image);
    const currentImages = formApiRef.current?.getState()?.values?.images || [];
    const number = Math.max(1, currentImages.indexOf(image) + 1);
    const uploadId = `turned_${Date.now()}`;
    setToolError(null);
    setTurn({ stage: 'turning', oldIds });
    try {
      // A photo added on this visit is still on the device; a saved one is fetched large
      const source = image.file
        ? image.file
        : await dispatch(fetchLargePhoto(listingId, savedImageIdOf(image)));
      const turned = await turnPhotoRight(source, number);
      if (hasSlots) {
        const slotId = oldIds.map(id => slotStateRef.current.slotMap[id]).find(Boolean);
        if (slotId) {
          setSlotMap(current => ({ ...current, [uploadId]: slotId }));
        }
      }
      setTurn({ stage: 'uploading', oldIds, uploadId });
      await onImageUpload({ id: uploadId, file: turned }, listingImageConfig);
      setTurn({ stage: 'placing', oldIds, uploadId });
    } catch (e) {
      // Take out the turned photo if it got into the list before failing
      const form = formApiRef.current;
      const images = form?.getState()?.values?.images || [];
      const index = images.findIndex(img => imageIdsOf(img).includes(uploadId));
      if (form && index >= 0) {
        form.mutators.remove('images', index);
      }
      setSlotMap(current => {
        const { [uploadId]: dropped, ...rest } = current;
        return rest;
      });
      setTurn(null);
      setToolError('rotateFailed');
    }
  };

  // CapeSwap new 12 (6): once the turned photo is uploaded and in the list, it takes the old
  // one's place
  useEffect(() => {
    if (!turn || turn.stage !== 'placing') {
      return;
    }
    const form = formApiRef.current;
    const images = form?.getState()?.values?.images || [];
    const newIndex = images.findIndex(img => imageIdsOf(img).includes(turn.uploadId));
    if (!form || newIndex < 0) {
      // Not in the list yet: the next drawing tries again
      return;
    }
    const oldIndex = images.findIndex(img => hasAnyId(img, turn.oldIds));
    if (oldIndex >= 0 && oldIndex !== newIndex) {
      const oldImage = images[oldIndex];
      form.mutators.move('images', newIndex, oldIndex);
      form.mutators.remove('images', newIndex > oldIndex ? oldIndex + 1 : oldIndex);
      props.onRemoveImage(oldImage?.id);
    }
    setSlotMap(current =>
      Object.keys(current).reduce(
        (map, id) => (turn.oldIds.includes(id) ? map : { ...map, [id]: current[id] }),
        {}
      )
    );
    if (coverIdsRef.current && coverIdsRef.current.some(id => turn.oldIds.includes(id))) {
      setCoverIds([turn.uploadId]);
    }
    setTurn(null);
  });

  // CapeSwap trust rebuild (4-3): once a photo has uploaded it is known by its real ID too, so
  // it stays in its slot after saving
  useEffect(() => {
    const formImages = formApiRef.current?.getState()?.values?.images;
    if (!hasSlots || !formImages) {
      return;
    }
    const filled = slotImages(photoSlots, slotMap, formImages);
    const additions = Object.keys(filled).reduce((added, slotId) => {
      const missingIds = imageIdsOf(filled[slotId]).filter(id => slotMap[id] !== slotId);
      return missingIds.reduce((acc, id) => ({ ...acc, [id]: slotId }), added);
    }, {});
    if (Object.keys(additions).length > 0) {
      setSlotMap(current => ({ ...current, ...additions }));
    }
  });

  return (
    <FinalForm
      {...props}
      // CapeSwap trust rebuild (4-3): the slots go with the photos
      onSubmit={(values, ...rest) =>
        props.onSubmit(
          hasSlots
            ? {
                ...values,
                capeswapPhotoSlots: {
                  slotMap: slotStateRef.current.slotMap,
                  skipped: slotStateRef.current.skippedSlots,
                },
                // CapeSwap new 12 (6): the cover the seller picked, put first when saving
                ...(toolsOn ? { capeswapCover: coverIdsRef.current } : {}),
              }
            : values,
          ...rest
        )
      }
      // Without this, reordering gets silently reverted when initialValues
      // recomputes (e.g. another photo finishing upload). Applies to the whole
      // form, not just "images" - a future field here inherits this too.
      keepDirtyOnReinitialize
      mutators={{ ...arrayMutators }}
      render={formRenderProps => {
        const {
          form,
          className,
          fetchErrors,
          handleSubmit,
          invalid,
          onRemoveImage,
          disabled,
          ready,
          saveActionMsg,
          updated,
          updateInProgress,
          touched,
          errors,
          values,
          listingImageConfig,
          maxImages,
          allFilesUploadedAndVerified,
          filesTabParams,
          filesRequired,
        } = formRenderProps;

        formApiRef.current = form;

        const images = values.images || [];
        const { aspectWidth = 1, aspectHeight = 1, variantPrefix } = listingImageConfig;
        const hasImageLimit = typeof maxImages === 'number';
        const isAtOrOverImageLimit = hasImageLimit && images.length >= maxImages;
        const isOverImageLimit = hasImageLimit && images.length > maxImages;

        const { publishListingError, showListingsError, updateListingError, uploadImageError } =
          fetchErrors || {};
        const uploadOverLimit = isUploadImageOverLimitError(uploadImageError);

        // imgs can contain added images (with temp ids) and submitted images with uniq ids.
        const arrayOfImgIds = imgs => imgs?.map(i => (typeof i.id === 'string' ? i.imageId : i.id));
        const imageIdsFromProps = arrayOfImgIds(images);
        const imageIdsFromPreviousSubmit = arrayOfImgIds(submittedImages);
        const imageArrayHasSameImages = isEqual(imageIdsFromProps, imageIdsFromPreviousSubmit);
        const submittedOnce = submittedImages.length > 0;
        const pristineSinceLastSubmit = submittedOnce && imageArrayHasSameImages;

        const submitReady = (updated && pristineSinceLastSubmit) || ready;
        const submitInProgress = updateInProgress;
        // CapeSwap new 12 (6): busy while photos go up one after another, or one is turned
        const toolsBusy = !!turn || !!batch || state.imageUploadRequested;
        const submitDisabled =
          invalid ||
          disabled ||
          submitInProgress ||
          state.imageUploadRequested ||
          ready ||
          isOverImageLimit ||
          !!turn ||
          !!batch;
        const imagesError = touched.images && errors?.images && errors.images[ARRAY_ERROR];

        // CapeSwap trust rebuild (4-3): the slots, and the photos that fill none (extra photos)
        const filled = hasSlots ? slotImages(photoSlots, slotMap, images) : {};
        const slottedImages = Object.values(filled);
        const extraIndices = images
          .map((image, i) => (slottedImages.includes(image) ? null : i))
          .filter(i => i !== null);
        const missingSlots = hasSlots ? missingPhotoSlots(photoSlots, filled, skippedSlots) : [];
        const emptySlots = photoSlots.filter(slot => !filled[slot.id]);
        const slotsBlockSave = hasSlots && props.requireSlots && missingSlots.length > 0;
        const slotNames = missingSlots
          .map(slot => intl.formatMessage({ id: `HeroDrop.photoSlots.${slot.id}.name` }))
          .join(', ');
        const flawSlotMissing = missingSlots.some(slot => slot.id === props.flawSlotId);
        const removeSlotPhoto = slotId => {
          const image = filled[slotId];
          const index = images.indexOf(image);
          setSlotMap(current => withoutSlot(current, slotId));
          if (index >= 0) {
            form.mutators.remove('images', index);
            onRemoveImage(image?.id);
          }
        };
        const submitDisabledWithSlots = submitDisabled || slotsBlockSave;

        // CapeSwap new 12 (6): with slots, the cover the seller picked (if it is still here);
        // otherwise the first slot photo, as before
        const coverImage =
          toolsOn && hasSlots ? images.find(image => hasAnyId(image, coverIds)) || null : null;
        const firstSlotImage = photoSlots.map(slot => filled[slot.id]).find(Boolean) || null;
        // A photo that is uploaded (or saved) can be turned or made the cover
        const isReadyImage = image => !!image && !!(image.attributes || image.imageId);

        const classes = classNames(css.root, className);

        return (
          <Form
            className={classes}
            onSubmit={e => {
              setSubmittedImages(images);
              handleSubmit(e);
            }}
          >
            {updateListingError ? (
              <p className={css.error}>
                <FormattedMessage id="EditListingPhotosForm.updateFailed" />
              </p>
            ) : null}

            {hasSlots ? (
              <section className={css.slotsSection} aria-labelledby="capeswapPhotoSlotsTitle">
                <h3 id="capeswapPhotoSlotsTitle" className={css.slotsTitle}>
                  <FormattedMessage
                    id="HeroDrop.photoSlots.title"
                    values={{
                      done: photoSlots.length - missingSlots.length,
                      count: photoSlots.length,
                    }}
                  />
                </h3>
                <p className={css.slotsHint}>
                  <FormattedMessage id="HeroDrop.photoSlots.hint" />
                </p>
                {!props.requireSlots && missingSlots.length > 0 ? (
                  <p className={css.slotsNotice}>
                    <FormattedMessage
                      id="HeroDrop.photoSlots.fillWhenYouCan"
                      values={{ count: missingSlots.length }}
                    />
                  </p>
                ) : null}
                <PhotoSlots
                  slots={photoSlots}
                  filled={filled}
                  skipped={skippedSlots}
                  coverImage={coverImage}
                  renderTools={
                    toolsOn
                      ? (slotId, image, slotName) =>
                          isReadyImage(image) ? (
                            <PhotoTools
                              isCover={coverImage ? image === coverImage : image === firstSlotImage}
                              onMakeCover={() => setCoverIds(imageIdsOf(image))}
                              onTurn={() => onTurnPhoto(image)}
                              disabled={toolsBusy}
                              which={slotName}
                            />
                          ) : null
                      : null
                  }
                  onAdd={(slotId, file) => {
                    form.change('addImage', file);
                    onImageUploadHandler(file, slotId);
                  }}
                  onRemove={removeSlotPhoto}
                  onMoveOut={slotId => setSlotMap(current => withoutSlot(current, slotId))}
                  onToggleSkip={(slotId, isSkipped) =>
                    setSkippedSlots(current =>
                      isSkipped
                        ? [...current.filter(id => id !== slotId), slotId]
                        : current.filter(id => id !== slotId)
                    )
                  }
                  addDisabled={state.imageUploadRequested || isAtOrOverImageLimit}
                  intl={intl}
                  aspectWidth={aspectWidth}
                  aspectHeight={aspectHeight}
                  variantPrefix={variantPrefix}
                />
                <h3 className={css.slotsTitle}>
                  <FormattedMessage id="HeroDrop.photoSlots.moreTitle" />
                </h3>
                <p className={css.slotsHint}>
                  <FormattedMessage id="HeroDrop.photoSlots.moreHint" />
                </p>
              </section>
            ) : null}

            <div className={classNames(css.imagesFieldArray, { [css.grabbingCursor]: isChoosing })}>
              <FieldArray
                name="images"
                validate={composeValidators(
                  nonEmptyArray(
                    intl.formatMessage({
                      id: 'EditListingPhotosForm.imageRequired',
                    })
                  )
                )}
              >
                {({ fields }) => {
                  // Bounds-checked move, shared by both arrows and Sortable's drag.
                  const moveImage = (fromIndex, toIndex) => {
                    if (toIndex < 0 || toIndex >= fields.length) {
                      return false;
                    }
                    fields.move(fromIndex, toIndex);
                    return true;
                  };
                  // CapeSwap trust rebuild (4-3): with slots, only the extra photos are in this
                  // list, so a drag moves between their places in the whole list
                  moveImageRef.current = hasSlots
                    ? (fromPlace, toPlace) =>
                        fromPlace >= 0 &&
                        toPlace >= 0 &&
                        toPlace < extraIndices.length &&
                        moveImage(extraIndices[fromPlace], extraIndices[toPlace])
                    : moveImage;
                  const extraCount = extraIndices.length;

                  return (
                    <div className={css.sortableImages} ref={sortableContainerRef}>
                      {fields.map((name, index) => {
                        const place = hasSlots ? extraIndices.indexOf(index) : index;
                        if (place < 0) {
                          // A slot photo: shown in its slot above
                          return null;
                        }
                        const count = hasSlots ? extraCount : fields.length;
                        const image = images[index];
                        const isCover = coverImage
                          ? image === coverImage
                          : hasSlots
                          ? slottedImages.length === 0 && place === 0
                          : index === 0;
                        const tile = (
                          <FieldListingImage
                            key={name}
                            name={name}
                            index={index}
                            position={place}
                            moveUpTo={hasSlots ? extraIndices[place - 1] ?? -1 : index - 1}
                            moveDownTo={
                              hasSlots ? extraIndices[place + 1] ?? fields.length : index + 1
                            }
                            count={count}
                            disableMoveUp={place === 0}
                            disableMoveDown={place === count - 1}
                            hideMoveControls={count === 1}
                            isCoverImage={isCover}
                            isChoosing={isChoosing}
                            onRemoveImage={imageId => {
                              fields.remove(index);
                              onRemoveImage(imageId);
                            }}
                            onMoveImage={(fromIndex, toIndex) => {
                              // Only arrows request focus-follow; drag skips this.
                              if (moveImage(fromIndex, toIndex)) {
                                setFocusRequest({
                                  index: toIndex,
                                  direction: toIndex < fromIndex ? 'up' : 'down',
                                });
                              }
                            }}
                            pendingFocusDirection={
                              focusRequest?.index === index ? focusRequest.direction : null
                            }
                            onFocusRequestHandled={clearFocusRequest}
                            intl={intl}
                            aspectWidth={aspectWidth}
                            aspectHeight={aspectHeight}
                            variantPrefix={variantPrefix}
                          />
                        );
                        const showUseAs = hasSlots && emptySlots.length > 0 && !!image;
                        // CapeSwap new 12 (6): "Make cover" and "Rotate" under the photo
                        const tools =
                          toolsOn && isReadyImage(image) ? (
                            <PhotoTools
                              isCover={isCover}
                              onMakeCover={() => {
                                if (hasSlots) {
                                  setCoverIds(imageIdsOf(image));
                                } else {
                                  moveImage(index, 0);
                                }
                              }}
                              onTurn={() => onTurnPhoto(image)}
                              disabled={toolsBusy}
                              which={intl.formatMessage(
                                { id: 'ListingImage.screenreader.currentPosition' },
                                { index: place + 1, count }
                              )}
                            />
                          ) : null;
                        return showUseAs || tools ? (
                          <div key={name} className={css.extraPhoto}>
                            {tile}
                            {tools}
                            {showUseAs ? (
                              <UseAsSlot
                                id={`capeswapUseAs-${index}`}
                                emptySlots={emptySlots}
                                position={place + 1}
                                intl={intl}
                                onPick={slotId => {
                                  const ids = imageIdsOf(images[index]);
                                  setSlotMap(current =>
                                    ids.reduce(
                                      (map, id) => ({ ...map, [id]: slotId }),
                                      withoutSlot(current, slotId)
                                    )
                                  );
                                  setSkippedSlots(current => current.filter(id => id !== slotId));
                                }}
                              />
                            ) : null}
                          </div>
                        ) : (
                          tile
                        );
                      })}
                    </div>
                  );
                }}
              </FieldArray>

              {images.length > 1 ? (
                <Sortable>
                  {sortableModule => (
                    <SortableController
                      sortableModule={sortableModule}
                      containerRef={sortableContainerRef}
                      moveImageRef={moveImageRef}
                      onDragStateChange={setIsDragging}
                      onChooseStateChange={setIsChoosing}
                    />
                  )}
                </Sortable>
              ) : null}

              {isAtOrOverImageLimit ? null : (
                <FieldAddImage
                  id="addImage"
                  name="addImage"
                  accept={ACCEPT_IMAGES}
                  className={isDragging ? css.addImageWrapperDragging : null}
                  isChoosing={isChoosing}
                  label={
                    <span className={css.chooseImageText}>
                      <span className={css.chooseImage}>
                        <FormattedMessage id="EditListingPhotosForm.chooseImage" />
                      </span>
                      <span className={css.imageTypes}>
                        <FormattedMessage id="HeroDrop.photos.imageTypes" />
                      </span>
                    </span>
                  }
                  type="file"
                  disabled={state.imageUploadRequested || toolsBusy}
                  formApi={form}
                  onImageUploadHandler={onImageUploadHandler}
                  multiple={toolsOn}
                  onFilesPicked={onFilesPicked}
                  aspectWidth={aspectWidth}
                  aspectHeight={aspectHeight}
                />
              )}
            </div>

            {imagesError ? <div className={css.arrayError}>{imagesError}</div> : null}

            {/* User friction #39: words, not only a spinner, while a photo is on its way */}
            {turn ? (
              // CapeSwap new 12 (6)
              <p className={css.uploadStatus} role="status">
                <FormattedMessage id="HeroDrop.new12.photoTools.rotating" />
              </p>
            ) : batch && batch.total > 1 ? (
              <p className={css.uploadStatus} role="status">
                <FormattedMessage
                  id="HeroDrop.new12.photoTools.adding"
                  values={{ number: batch.number, total: batch.total }}
                />
              </p>
            ) : state.imageUploadRequested ? (
              <p className={css.uploadStatus} role="status">
                <FormattedMessage
                  id={state.preparing ? 'HeroDrop.photos.preparing' : 'HeroDrop.photos.uploading'}
                />
              </p>
            ) : null}
            {leftOut > 0 && !batch ? (
              <p className={css.uploadStatus} role="status">
                <FormattedMessage
                  id="HeroDrop.new12.photoTools.leftOut"
                  values={{ count: leftOut, max: maxImages }}
                />
              </p>
            ) : null}
            {toolError ? (
              <p className={css.error} role="alert">
                <FormattedMessage id={`HeroDrop.new12.photoTools.${toolError}`} />
              </p>
            ) : null}

            <ImageUploadError
              uploadOverLimit={uploadOverLimit}
              uploadImageError={uploadImageError}
              heicFailed={state.heicFailed}
            />

            {hasSlots ? null : (
              <p className={css.tip}>
                {/* User friction #50: "Upload 2-3 good-quality photos" was the template's tip */}
                <FormattedMessage id="HeroDrop.photos.tip" />
              </p>
            )}

            <div className={css.submitSection}>
              <PublishListingError error={publishListingError} />
              <ShowListingsError error={showListingsError} />

              {filesRequired && !allFilesUploadedAndVerified ? (
                <p className={css.filesNotReady}>
                  <FormattedMessage
                    id="EditListingPhotosForm.filesNotReady"
                    values={{
                      filesTabLink: (
                        <NamedLink name="EditListingPage" params={filesTabParams}>
                          <FormattedMessage id="EditListingPhotosForm.filesTabLinkText" />
                        </NamedLink>
                      ),
                    }}
                  />
                </p>
              ) : null}

              {/* CapeSwap trust rebuild (4-3): why the step can't be saved yet */}
              {slotsBlockSave ? (
                <p className={css.slotsMissing} role="status">
                  <FormattedMessage
                    id="HeroDrop.photoSlots.missing"
                    values={{ count: missingSlots.length, names: slotNames }}
                  />
                  {flawSlotMissing ? (
                    <>
                      {' '}
                      <FormattedMessage id="HeroDrop.photoSlots.flawReason" />
                    </>
                  ) : null}
                </p>
              ) : null}

              {isOverImageLimit ? (
                <p className={css.error}>
                  <FormattedMessage
                    id="EditListingPhotosForm.maxImagesExceeded"
                    values={{ maxImages }}
                  />
                </p>
              ) : null}

              <Button
                className={css.submitButton}
                type="submit"
                inProgress={submitInProgress}
                disabled={submitDisabledWithSlots}
                ready={submitReady}
              >
                {saveActionMsg}
              </Button>
            </div>
          </Form>
        );
      }}
    />
  );
};

export default EditListingPhotosForm;
