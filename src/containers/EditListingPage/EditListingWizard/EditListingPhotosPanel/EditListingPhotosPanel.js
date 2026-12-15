import React, { useState } from 'react';
import classNames from 'classnames';

// Import configs and util modules
import { FormattedMessage } from '../../../../util/reactIntl';
import { LISTING_STATE_DRAFT } from '../../../../util/types';
import { getListingImageMaxCount } from '../../../../util/configHelpers';

// Import shared components
import { H3, ListingLink } from '../../../../components';

// Import modules from this directory
import EditListingPhotosForm from './EditListingPhotosForm';
import css from './EditListingPhotosPanel.module.css';
// CapeSwap AI: the seller checks what the AI filled in before publishing
import AiReviewBox, { isReviewDone, needsAiReview } from '../CapeSwapAi/AiReviewBox';
// CapeSwap trust rebuild (4-1): "3. Photos"; the AI check moves to the price step
import { isSellFormOrderOn } from '../../../../util/capeswapGrades';
// CapeSwap Photo proof: a photo of the item with a one-time code
import { useDispatch } from 'react-redux';
import { useConfiguration } from '../../../../context/configurationContext';
import { useAiFeatures } from '../../../../util/capeswapAi';
import PhotoProof from '../../../../components/CapeSwapPhotoProof/PhotoProof';
import { requestShowListing } from '../../EditListingPage.duck';
// CapeSwap Photo descriptions: the alt text of each photo
import PhotoDescriptions from './PhotoDescriptions';
import PhotoRequestsPanel from '../CapeSwapFirsts/PhotoRequestsPanel';
// CapeSwap Box Condition Map (1): its dots keep pointing at the same photos
import { remapPhotoNumbers } from '../../../../util/capeswapFirstsFields';
import { listingImageApiId, listingImageIdString } from '../../EditListingPage.shared';
// CapeSwap trust rebuild (4-3): required photo slots
import trust from '../../../../config/configCapeSwapTrust';
import {
  imagesInSlotOrder,
  photoSlotsFor,
  photoSlotsUpdate,
  savedPhotoSlots,
  savedSkippedSlots,
  slotImages,
} from '../../../../util/capeswapPhotoSlots';
// CapeSwap new 12 (6): the cover the seller picks goes first, even before the slot photos
import { useNew12 } from '../../../../util/capeswapNew12';
import {
  coverPhotoUpdate,
  savedCoverIds,
  withCoverFirst,
} from '../../../../util/capeswapPhotoTools';

const getInitialValues = params => {
  const { images = [] } = params;
  return { images };
};

/**
 * The EditListingPhotosPanel component.
 *
 * @component
 * @param {Object} props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that overrides the default class for the root element
 * @param {Object} props.errors - The errors object
 * @param {boolean} props.disabled - Whether the form is disabled
 * @param {boolean} props.ready - Whether the form is ready
 * @param {Array} props.images - The images array
 * @param {propTypes.ownListing} props.listing - The listing object
 * @param {Function} props.onImageUpload - The image upload function
 * @param {string} props.submitButtonText - The submit button text
 * @param {boolean} props.panelUpdated - Whether the panel is updated
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {Function} props.onSubmit - The submit function
 * @param {Function} props.onRemoveImage - The remove image function
 * @param {Object} props.listingImageConfig - The listing image config
 * @returns {JSX.Element}
 */
const EditListingPhotosPanel = props => {
  const {
    className,
    rootClassName,
    errors,
    disabled,
    ready,
    listing,
    onImageUpload,
    submitButtonText,
    panelUpdated,
    updateInProgress,
    onSubmit,
    onRemoveImage,
    listingImageConfig,
    listingTypes = [],
    updatePageTitle: UpdatePageTitle,
    intl,
    allFilesUploadedAndVerified,
    filesTabParams,
    filesRequired,
    params = {},
  } = props;

  // CapeSwap AI: a draft the AI helped fill in can't be published until the seller ticks that
  // they checked the condition, the flaws and the price.
  const [aiChecks, setAiChecks] = useState({});
  const aiFeatures = useAiFeatures();
  const dispatch = useDispatch();
  const config = useConfiguration();
  // Photo proof needs the listing saved with at least one photo to compare with
  const showPhotoProof =
    aiFeatures.photoProof && !!listing?.id && (listing?.images || []).length > 0;
  const sellFormOrder = isSellFormOrderOn();
  const showAiReview = !sellFormOrder && needsAiReview(listing);
  const aiReviewMissing = showAiReview && !isReviewDone(aiChecks);
  const aiMeta = listing?.attributes?.privateData?.capeswapAi;

  const rootClass = rootClassName || css.root;
  const classes = classNames(rootClass, className);
  const isPublished = listing?.id && listing?.attributes?.state !== LISTING_STATE_DRAFT;
  const listingType = listing?.attributes?.publicData?.listingType;
  const listingTypeConfig = listingTypes.find(conf => conf.listingType === listingType);
  const maxImages = getListingImageMaxCount(listingTypeConfig);

  // CapeSwap trust rebuild (4-3): the slots this listing asks for (category, Box and Flaws)
  const listingPublicData = listing?.attributes?.publicData;
  const photoSlots = photoSlotsFor(listingPublicData);
  const photoToolsOn = useNew12('photoTools');

  const panelHeadingProps = isPublished
    ? {
        id: 'EditListingPhotosPanel.title',
        values: { listingTitle: <ListingLink listing={listing} />, lineBreak: <br /> },
        messageProps: { listingTitle: listing.attributes.title },
      }
    : {
        id: 'EditListingPhotosPanel.createListingTitle',
        values: { lineBreak: <br /> },
        messageProps: {},
      };

  return (
    <main className={classes}>
      <UpdatePageTitle
        panelHeading={intl.formatMessage(
          { id: panelHeadingProps.id },
          { ...panelHeadingProps.messageProps }
        )}
      />
      <H3 as="h1">
        <FormattedMessage id={panelHeadingProps.id} values={{ ...panelHeadingProps.values }} />
      </H3>

      {/* CapeSwap trust rebuild (4-1): the photos are part 3 of the numbered sell form */}
      {sellFormOrder ? (
        <h2 className={css.capeswapStepTitle}>
          <FormattedMessage id="HeroDrop.sellForm.photosTitle" />
        </h2>
      ) : null}

      {/* CapeSwap Photo Request (2): the photos buyers asked for, each with "Add photo" */}
      <PhotoRequestsPanel
        listing={listing}
        onAdded={() => dispatch(requestShowListing({ id: listing.id }, config))}
      />

      {showAiReview ? (
        <AiReviewBox
          meta={aiMeta}
          checks={aiChecks}
          onChange={(item, checked) => setAiChecks(current => ({ ...current, [item]: checked }))}
        />
      ) : null}

      <EditListingPhotosForm
        className={css.form}
        disabled={disabled || aiReviewMissing}
        ready={ready}
        fetchErrors={errors}
        initialValues={getInitialValues(props)}
        onImageUpload={onImageUpload}
        photoSlots={photoSlots}
        initialSlotMap={savedPhotoSlots(listingPublicData)}
        initialSkippedSlots={savedSkippedSlots(listingPublicData, photoSlots)}
        requireSlots={!isPublished}
        flawSlotId={trust.flawPhotoSlot}
        listingId={listing?.id}
        initialCoverIds={photoToolsOn ? savedCoverIds(listingPublicData) : null}
        onSubmit={values => {
          const { addImage, capeswapPhotoSlots, capeswapCover, ...updateValues } = values;
          // CapeSwap trust rebuild (4-3): the slot photos first, in slot order, and which photo
          // fills which slot
          let photoSlotsData = {};
          if (photoSlots.length > 0 && capeswapPhotoSlots) {
            const filled = slotImages(
              photoSlots,
              capeswapPhotoSlots.slotMap,
              updateValues.images || []
            );
            updateValues.images = imagesInSlotOrder(updateValues.images, photoSlots, filled);
            photoSlotsData = photoSlotsUpdate(photoSlots, filled, capeswapPhotoSlots.skipped);
            // CapeSwap new 12 (6): the picked cover first, and kept on the listing so the next
            // save puts it first again
            if (photoToolsOn && capeswapCover !== undefined) {
              updateValues.images = withCoverFirst(updateValues.images, capeswapCover);
              const cover = coverPhotoUpdate(updateValues.images, capeswapCover);
              if (cover.coverPhoto || listingPublicData?.coverPhoto) {
                photoSlotsData = { ...photoSlotsData, ...cover };
              }
            }
          }
          // CapeSwap AI: record that the seller checked the AI's suggestions
          const aiReviewedMaybe = showAiReview
            ? {
                privateData: {
                  capeswapAi: {
                    ...aiMeta,
                    needsReview: false,
                    reviewedAt: new Date().toISOString(),
                  },
                },
              }
            : {};
          // CapeSwap Box Condition Map (1): reordered or removed photos keep the dots right
          const remapped = remapPhotoNumbers(
            listing?.attributes?.publicData,
            (listing?.images || []).map(img => img?.id?.uuid),
            (updateValues.images || []).map(img => listingImageIdString(listingImageApiId(img)))
          );
          const publicDataUpdate = { ...remapped, ...photoSlotsData };
          const remappedMaybe =
            Object.keys(publicDataUpdate).length > 0 ? { publicData: publicDataUpdate } : {};
          onSubmit({ ...updateValues, ...aiReviewedMaybe, ...remappedMaybe });
        }}
        onRemoveImage={onRemoveImage}
        saveActionMsg={submitButtonText}
        updated={panelUpdated}
        updateInProgress={updateInProgress}
        listingImageConfig={listingImageConfig}
        maxImages={maxImages}
        allFilesUploadedAndVerified={allFilesUploadedAndVerified}
        filesTabParams={filesTabParams}
        filesRequired={filesRequired}
      />

      {aiFeatures.altText && listing?.id ? (
        <PhotoDescriptions
          listing={listing}
          // A new listing's photos are described right after they are saved (the editor moves
          // on to the next step); a listing being edited gets them here
          writeMissing={!['new', 'draft'].includes(params.type)}
          variantPrefix={listingImageConfig?.variantPrefix}
          onSaved={() => dispatch(requestShowListing({ id: listing.id }, config))}
        />
      ) : null}

      {showPhotoProof ? (
        <div className={css.photoProof}>
          <PhotoProof
            listing={listing}
            onDone={() => dispatch(requestShowListing({ id: listing.id }, config))}
          />
        </div>
      ) : null}
    </main>
  );
};

export default EditListingPhotosPanel;
