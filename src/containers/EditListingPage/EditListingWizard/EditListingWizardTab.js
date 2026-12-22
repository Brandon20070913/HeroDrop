import React from 'react';

// Import configs and util modules
import {
  LISTING_PAGE_PARAM_TYPE_DRAFT,
  LISTING_PAGE_PARAM_TYPE_NEW,
} from '../../../util/urlHelpers';
import { ensureListing } from '../../../util/data';
import { createResourceLocatorString } from '../../../util/routes';
import { fetchAiFeatures } from '../../../util/capeswapAi';
import { postJson } from '../../../util/capeswapOneTap';
import { useFirsts } from '../../../util/capeswapFirsts';
import { useFeature22 } from '../../../util/capeswapFeatures22';
import { useProtection } from '../../../util/capeswapProtection';
import { trustLevelOf, trustPartsOf } from '../../../util/capeswapTrustLevel';
import { TrustLevelBar } from '../../../components';

// CapeSwap Ships to my country (22 features, 12): the "Ships to" styles load here, before the
// editor's panels, the same order as in the styleguide (where the checkout form brings them
// first). A different order makes the CSS bundler warn, and the build on Render stops on
// warnings.
import '../../../components/CapeSwapShipsTo/ShipsToField';

// Import modules from this directory
import EditListingAvailabilityPanel from './EditListingAvailabilityPanel/EditListingAvailabilityPanel';
import EditListingDetailsPanel from './EditListingDetailsPanel/EditListingDetailsPanel';
import EditListingDeliveryPanel from './EditListingDeliveryPanel/EditListingDeliveryPanel';
import EditListingFilesPanel from './EditListingFilesPanel/EditListingFilesPanel';
import EditListingLocationPanel from './EditListingLocationPanel/EditListingLocationPanel';
import EditListingPhotosPanel from './EditListingPhotosPanel/EditListingPhotosPanel';
import EditListingPricingPanel from './EditListingPricingPanel/EditListingPricingPanel';
import EditListingPricingAndStockPanel from './EditListingPricingAndStockPanel/EditListingPricingAndStockPanel';
import EditListingStylePanel from './EditListingStylePanel/EditListingStylePanel';
// CapeSwap 20 Firsts: the sell form's own steps
import EditListingCarePanel from './CapeSwapFirsts/EditListingCarePanel';
import EditListingBoxPanel from './CapeSwapFirsts/EditListingBoxPanel';
import EditListingProofPanel from './CapeSwapFirsts/EditListingProofPanel';
import { CARE, BOX_CONDITION, PROOF } from './CapeSwapFirsts/firstsTabs';
// CapeSwap trust rebuild (4-1): the Condition step, after Details
import EditListingConditionPanel from './CapeSwapTrust/EditListingConditionPanel';
// CapeSwap protection suite: the "Buyer protection" step, the last one before publishing
import EditListingProtectionPanel from './CapeSwapProtection/EditListingProtectionPanel';

import css from './EditListingWizardTab.module.css';

export const DETAILS = 'details';
export const PRICING = 'pricing';
export const PRICING_AND_STOCK = 'pricing-and-stock';
export const DELIVERY = 'delivery';
export const FILES = 'files';
export const LOCATION = 'location';
export const AVAILABILITY = 'availability';
export const PHOTOS = 'photos';
export const STYLE = 'style';
export const CONDITION = 'condition';
export const PROTECTION = 'protection';
export { CARE, BOX_CONDITION, PROOF };

// EditListingWizardTab component supports these tabs
export const SUPPORTED_TABS = [
  DETAILS,
  PRICING,
  PRICING_AND_STOCK,
  DELIVERY,
  FILES,
  LOCATION,
  AVAILABILITY,
  PHOTOS,
  STYLE,
  CARE,
  BOX_CONDITION,
  PROOF,
  CONDITION,
  PROTECTION,
];

const pathParamsToNextTab = (params, tab, marketplaceTabs) => {
  const nextTabIndex = marketplaceTabs.findIndex(s => s === tab) + 1;
  const nextTab =
    nextTabIndex < marketplaceTabs.length
      ? marketplaceTabs[nextTabIndex]
      : marketplaceTabs[marketplaceTabs.length - 1];
  return { ...params, tab: nextTab };
};

// When user has update draft listing, he should be redirected to next EditListingWizardTab
const redirectAfterDraftUpdate = (listingId, params, tab, marketplaceTabs, history, routes) => {
  const listingUUID = listingId.uuid;
  const currentPathParams = {
    ...params,
    type: LISTING_PAGE_PARAM_TYPE_DRAFT,
    id: listingUUID,
  };

  // Replace current "new" path to "draft" path.
  // Browser's back button should lead to editing current draft instead of creating a new one.
  if (params.type === LISTING_PAGE_PARAM_TYPE_NEW) {
    const draftURI = createResourceLocatorString('EditListingPage', routes, currentPathParams, {});
    history.replace(draftURI);
  }

  // Redirect to next tab
  const nextPathParams = pathParamsToNextTab(currentPathParams, tab, marketplaceTabs);
  const to = createResourceLocatorString('EditListingPage', routes, nextPathParams, {});
  history.push(to);
};

/**
 * A single tab on the EditListingWizard.
 *
 * @component
 * @param {Object} props
 * @returns {JSX.Element} EditListingWizardTab component
 */
const EditListingWizardTab = props => {
  const {
    tab,
    marketplaceTabs,
    params,
    locationSearch,
    errors,
    fetchInProgress,
    newListingPublished,
    handleCreateFlowTabScrolling,
    handlePublishListing,
    history,
    images,
    listing,
    weeklyExceptionQueries,
    monthlyExceptionQueries,
    allExceptions,
    onFetchExceptions,
    onAddAvailabilityException,
    onDeleteAvailabilityException,
    onUpdateListing,
    onCreateListingDraft,
    onImageUpload,
    onManageDisableScrolling,
    onListingTypeChange,
    onRemoveImage,
    updatedTab,
    updateInProgress,
    tabSubmitButtonText,
    config,
    routeConfiguration,
    intl,
    fileUploads,
    fileUploadsDisabled,
    onUploadFile,
    onClearUploadedFiles,
    onDownloadFile,
    hasPendingFileUploads,
    allFilesUploadedAndVerified,
    filesRequired,
  } = props;

  // CapeSwap 22 features: New seller limits (3), Too-good-to-be-true check (4), review gate.
  // While one is on, a saved change to a live listing is checked by the server right away.
  const sellerLimitsOn = useFeature22('sellerLimits');
  const priceCheckOn = useFeature22('priceCheck');
  const reviewGateOn = useFeature22('reviewGate');
  // CapeSwap protection suite: the same, for what a live listing needs
  const { on: protectionOn } = useProtection();
  const listingProtectionOn =
    protectionOn.proofCode ||
    protectionOn.editionLock ||
    protectionOn.flatLay ||
    protectionOn.certPhoto ||
    protectionOn.banGraph;
  const safetyRulesOn = sellerLimitsOn || priceCheckOn || reviewGateOn || listingProtectionOn;

  const { type } = params;
  const isNewURI = type === LISTING_PAGE_PARAM_TYPE_NEW;
  const isDraftURI = type === LISTING_PAGE_PARAM_TYPE_DRAFT;
  const isNewListingFlow = isNewURI || isDraftURI;

  const currentListing = ensureListing(listing);

  // Boost trust (fix #28): once the listing is live, its trust steps show "Trust level 3 of 6"
  const firsts = useFirsts();
  const trustParts = isNewListingFlow
    ? []
    : trustPartsOf(currentListing, { firsts, listingFields: config.listing?.listingFields });
  const trustLevel =
    trustParts.length > 0 ? (
      <TrustLevelBar className={css.trustLevel} level={trustLevelOf(trustParts)} />
    ) : null;

  // New listing flow has automatic redirects to new tab on the wizard
  // and the last panel calls publishListing API endpoint.
  const automaticRedirectsForNewListingFlow = (tab, listingId) => {
    if (tab !== marketplaceTabs[marketplaceTabs.length - 1]) {
      // Create listing flow: smooth scrolling polyfill to scroll to correct tab
      handleCreateFlowTabScrolling(false);

      // After successful saving of draft data, user should be redirected to next tab
      redirectAfterDraftUpdate(
        listingId,
        params,
        tab,
        marketplaceTabs,
        history,
        routeConfiguration
      );
    } else {
      handlePublishListing(listingId);
    }
  };

  const onCompleteEditListingWizardTab = (tab, updateValues) => {
    const onUpdateListingOrCreateListingDraft = isNewURI
      ? (tab, values) => onCreateListingDraft(values, config)
      : (tab, values) => onUpdateListing(tab, values, config);

    const updateListingValues = isNewURI
      ? updateValues
      : { ...updateValues, id: currentListing.id };

    return onUpdateListingOrCreateListingDraft(tab, updateListingValues)
      .then(r => {
        // In Availability tab, the submitted data (plan) is inside a modal
        // We don't redirect provider immediately after plan is set
        if (isNewListingFlow && tab !== AVAILABILITY) {
          const listingId = r.data.data.id;
          // CapeSwap Photo descriptions: the AI describes the photos just saved. Nothing here
          // waits for it; the seller can check and change them in the photos step.
          // CapeSwap Get found on Google: the page title and preview description are written
          // as the listing is published (the last step)
          const isPhotos = tab === PHOTOS;
          const isPublishing = tab === marketplaceTabs[marketplaceTabs.length - 1];
          if ((isPhotos || isPublishing) && listingId?.uuid) {
            fetchAiFeatures().then(features => {
              if (isPhotos && features.altText) {
                postJson('/api/ai/alt-text', { listingId: listingId.uuid });
              }
              if (isPublishing && features.seo) {
                postJson('/api/ai/seo', { listingId: listingId.uuid });
              }
            });
          }
          automaticRedirectsForNewListingFlow(tab, listingId);
        } else if (currentListing.id) {
          // CapeSwap: a saved change to a live listing gets the listing checks (Knockoff word
          // check, Reused photo catcher). The answer shows on the listing page; nothing here
          // waits for it.
          fetchAiFeatures().then(features => {
            // (The 22 features' safety rules run in the same check: limits, price, review gate)
            if (features.knockoffCheck || features.photoReuse || safetyRulesOn) {
              postJson('/api/ai/check-listing', { listingId: currentListing.id.uuid });
            }
            // CapeSwap Get found on Google: new words when the title, description or fields
            // changed (the server checks, so an unchanged listing costs nothing)
            if (features.seo) {
              postJson('/api/ai/seo', { listingId: currentListing.id.uuid });
            }
          });
        }
      })
      .catch(e => {
        // No need for extra actions
      });
  };

  const isLastTab = tab => tab === marketplaceTabs[marketplaceTabs.length - 1];
  const filesTabParams = { ...params, tab: FILES };

  const panelProps = tab => {
    return {
      className: css.panel,
      errors,
      listing,
      panelUpdated: updatedTab === tab,
      params,
      locationSearch,
      updateInProgress,
      // newListingPublished and fetchInProgress are flags for the last wizard tab
      ready: newListingPublished,
      // Files need to be uploaded and verified when publishing the listing
      // (if specified in the listing type config)
      disabled:
        fetchInProgress ||
        (isLastTab(tab) && filesRequired && (fileUploadsDisabled || !allFilesUploadedAndVerified)),
      submitButtonText: tabSubmitButtonText,
      listingTypes: config.listing.listingTypes,
      onManageDisableScrolling,
      onSubmit: values => {
        return onCompleteEditListingWizardTab(tab, values);
      },
      intl,
      // Fix round 2, fix 5: the tab title stays "Sell an item | CapeSwap" or "Edit listing |
      // CapeSwap" (EditListingPage.js) on every step, so a step no longer renames it
      updatePageTitle: () => null,
    };
  };

  // TODO: add missing cases for supported tabs
  switch (tab) {
    case DETAILS: {
      return (
        <EditListingDetailsPanel
          {...panelProps(DETAILS)}
          onListingTypeChange={onListingTypeChange}
          config={config}
          // CapeSwap AI: Snap and list uploads its photos like the photos step does
          onImageUpload={onImageUpload}
          listingImageConfig={config.layout.listingImage}
        />
      );
    }
    case PRICING_AND_STOCK: {
      return (
        <EditListingPricingAndStockPanel
          {...panelProps(PRICING_AND_STOCK)}
          marketplaceCurrency={config.currency}
          listingMinimumPriceSubUnits={config.listingMinimumPriceSubUnits}
          quickList={isNewListingFlow}
          trustLevel={trustLevel}
        />
      );
    }
    case PRICING: {
      return (
        <EditListingPricingPanel
          {...panelProps(PRICING)}
          marketplaceCurrency={config.currency}
          listingMinimumPriceSubUnits={config.listingMinimumPriceSubUnits}
        />
      );
    }
    case DELIVERY: {
      return (
        <EditListingDeliveryPanel {...panelProps(DELIVERY)} marketplaceCurrency={config.currency} />
      );
    }
    case FILES: {
      return (
        <EditListingFilesPanel
          {...panelProps(FILES)}
          onUploadFile={onUploadFile}
          onClearUploadedFiles={onClearUploadedFiles}
          onDownloadFile={onDownloadFile}
          fileUploads={fileUploads}
          fileUploadsDisabled={fileUploadsDisabled}
          hasPendingFileUploads={hasPendingFileUploads}
        />
      );
    }
    case LOCATION: {
      return <EditListingLocationPanel {...panelProps(LOCATION)} />;
    }
    case AVAILABILITY: {
      return (
        <EditListingAvailabilityPanel
          allExceptions={allExceptions}
          weeklyExceptionQueries={weeklyExceptionQueries}
          monthlyExceptionQueries={monthlyExceptionQueries}
          onFetchExceptions={onFetchExceptions}
          onAddAvailabilityException={onAddAvailabilityException}
          onDeleteAvailabilityException={onDeleteAvailabilityException}
          onNextTab={() =>
            redirectAfterDraftUpdate(
              listing.id,
              params,
              tab,
              marketplaceTabs,
              history,
              routeConfiguration
            )
          }
          config={config}
          history={history}
          routeConfiguration={routeConfiguration}
          {...panelProps(AVAILABILITY)}
        />
      );
    }
    case PHOTOS: {
      return (
        <EditListingPhotosPanel
          {...panelProps(PHOTOS)}
          listingImageConfig={config.layout.listingImage}
          images={images}
          onImageUpload={onImageUpload}
          onRemoveImage={onRemoveImage}
          allFilesUploadedAndVerified={allFilesUploadedAndVerified}
          filesTabParams={filesTabParams}
          filesRequired={filesRequired}
        />
      );
    }
    case STYLE: {
      return (
        <EditListingStylePanel
          {...panelProps(STYLE)}
          listingImageConfig={config.layout.listingImage}
          images={images}
          allFilesUploadedAndVerified={allFilesUploadedAndVerified}
          filesTabParams={filesTabParams}
          filesRequired={filesRequired}
        />
      );
    }
    case CONDITION: {
      // CapeSwap trust rebuild (4-1): 1 Condition, 2 Box, contents and flaws
      return (
        <EditListingConditionPanel
          {...panelProps(CONDITION)}
          listingFields={config.listing.listingFields}
        />
      );
    }
    case CARE: {
      // CapeSwap Care Badges (4): its photo of the item lit up joins the listing photos
      return (
        <EditListingCarePanel
          {...panelProps(CARE)}
          images={images}
          onImageUpload={onImageUpload}
          listingImageConfig={config.layout.listingImage}
          trustLevel={trustLevel}
        />
      );
    }
    case BOX_CONDITION: {
      // CapeSwap Box Condition Map (1): its close-up photos join the listing photos
      return (
        <EditListingBoxPanel
          {...panelProps(BOX_CONDITION)}
          images={images}
          onImageUpload={onImageUpload}
          listingImageConfig={config.layout.listingImage}
          trustLevel={trustLevel}
        />
      );
    }
    case PROOF: {
      // CapeSwap 20 Firsts, Batch 2: the sticker close-up joins the listing photos
      return (
        <EditListingProofPanel
          {...panelProps(PROOF)}
          images={images}
          onImageUpload={onImageUpload}
          listingImageConfig={config.layout.listingImage}
          listingFields={config.listing.listingFields}
          quickList={isNewListingFlow}
          trustLevel={trustLevel}
        />
      );
    }
    case PROTECTION: {
      // CapeSwap protection suite: its close-ups join the listing photos
      return (
        <EditListingProtectionPanel
          {...panelProps(PROTECTION)}
          images={images}
          onImageUpload={onImageUpload}
          listingImageConfig={config.layout.listingImage}
        />
      );
    }
    default:
      return null;
  }
};

export default EditListingWizardTab;
