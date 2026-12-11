import React from 'react';
import { compose } from 'redux';
import { connect } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { propTypes } from '../../util/types';
import { PROFILE_PAGE_PENDING_APPROVAL_VARIANT } from '../../util/urlHelpers';
import { ensureCurrentUser } from '../../util/data';
import {
  initialValuesForUserFields,
  isUserAuthorized,
  pickUserFieldsData,
  showCreateListingLinkForUser,
} from '../../util/userHelpers';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { BADGE_STYLE_KEY } from '../../util/heroDropBadges';
import { KEEP_ALL_UPDATED_KEY, SHOW_VALUES_KEY } from '../../util/capeswapCollection';
import { isRanksOn, SHOW_NAME_KEY } from '../../util/capeswapRanks';
import { syncShownValuesForOwnCollection } from '../ProfilePage/ProfileCollection.duck';

import { H3, Page, UserNav, NamedLink, LayoutSingleColumn } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import ProfileSettingsForm from './ProfileSettingsForm/ProfileSettingsForm';
import {
  BlockedPeople,
  VerifiedLinksSettings,
} from '../../components/CapeSwapSafety/VerifiedLinksSettings';
import AwaySettings from './AwaySettings';
import ShopMakeoverSettings from '../../components/CapeSwapShopMakeover/ShopMakeoverSettings';

import { updateProfile, uploadImage } from './ProfileSettingsPage.duck';
import css from './ProfileSettingsPage.module.css';

const onImageUploadHandler = (values, fn) => {
  const { id, imageId, file } = values;
  if (file) {
    fn({ id, imageId, file });
  }
};

const ViewProfileLink = props => {
  const { userUUID, isUnauthorizedUser } = props;
  return userUUID && isUnauthorizedUser ? (
    <NamedLink
      className={css.profileLink}
      name="ProfilePageVariant"
      params={{ id: userUUID, variant: PROFILE_PAGE_PENDING_APPROVAL_VARIANT }}
    >
      <FormattedMessage id="ProfileSettingsPage.viewProfileLink" />
    </NamedLink>
  ) : userUUID ? (
    <NamedLink className={css.profileLink} name="ProfilePage" params={{ id: userUUID }}>
      <FormattedMessage id="ProfileSettingsPage.viewProfileLink" />
    </NamedLink>
  ) : null;
};

/**
 * ProfileSettingsPage
 *
 * @component
 * @param {Object} props
 * @param {propTypes.currentUser} props.currentUser - The current user
 * @param {Object} props.image - The image
 * @param {string} props.image.id - The image id
 * @param {propTypes.uuid} props.image.imageId - The image id
 * @param {File} props.image.file - The image file
 * @param {propTypes.image} props.image.uploadedImage - The uploaded image
 * @param {Function} props.onImageUpload - The image upload function
 * @param {Function} props.onUpdateProfile - The update profile function
 * @param {boolean} props.scrollingDisabled - Whether the scrolling is disabled
 * @param {boolean} props.updateInProgress - Whether the update is in progress
 * @param {propTypes.error} props.updateProfileError - The update profile error
 * @param {propTypes.error} props.uploadImageError - The upload image error
 * @param {boolean} props.uploadInProgress - Whether the upload is in progress
 * @returns {JSX.Element}
 */
export const ProfileSettingsPageComponent = props => {
  const config = useConfiguration();
  const intl = useIntl();
  const {
    currentUser,
    image,
    onImageUpload,
    onUpdateProfile,
    onSyncShownValues = () => null,
    scrollingDisabled,
    updateInProgress,
    updateProfileError,
    uploadImageError,
    uploadInProgress,
  } = props;

  const { userTypes = [] } = config.user;
  // CapeSwap: the Trusted Seller badge style is picked on the profile page, and only by sellers
  // who earned the badge, so the Console field is left out of this form (and its value kept)
  const userFields = (config.user.userFields || []).filter(uf => uf.key !== BADGE_STYLE_KEY);
  const publicUserFields = userFields.filter(uf => uf.scope === 'public');

  const handleSubmit = (values, userType) => {
    const {
      firstName,
      lastName,
      displayName,
      bio: rawBio,
      showCollectionValues,
      keepCapeswapValues,
      showNameOnBoards,
      ...rest
    } = values;
    // CapeSwap, the two Values switches, both off unless switched on:
    // "Show values on my shared collection" (public data, so visitors' pages know it) and
    // "Keep all items updated with CapeSwap value when available" (private data)
    const showValues = showCollectionValues === true;
    const keepAllUpdated = keepCapeswapValues === true;
    const savedShowValues =
      currentUser?.attributes?.profile?.publicData?.[SHOW_VALUES_KEY] === true;
    const showValuesChanged = showValues !== savedShowValues;

    const displayNameMaybe = displayName
      ? { displayName: displayName.trim() }
      : { displayName: null };

    // Ensure that the optional bio is a string
    const bio = rawBio || '';

    const profile = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      ...displayNameMaybe,
      bio,
      publicData: {
        ...pickUserFieldsData(rest, 'public', userType, userFields),
        [SHOW_VALUES_KEY]: showValues,
        // Trust rebuild 6-3: "Show my name as a buyer in the Hall of Fame", off unless the
        // member switches it on. Left as it is while ranks are off.
        ...(isRanksOn() ? { [SHOW_NAME_KEY]: showNameOnBoards === true } : {}),
      },
      privateData: {
        [KEEP_ALL_UPDATED_KEY]: keepAllUpdated,
      },
    };
    const uploadedImage = props.image;

    // Update profileImage only if file system has been accessed
    const updatedValues =
      uploadedImage && uploadedImage.imageId && uploadedImage.file
        ? { ...profile, profileImageId: uploadedImage.imageId }
        : profile;

    const saving = onUpdateProfile(updatedValues);
    // The values visitors may see on the collection items follow the switch
    if (showValuesChanged && saving && typeof saving.then === 'function') {
      saving
        .then(result => (result?.error ? null : onSyncShownValues(showValues)))
        .catch(() => null);
    }
  };

  const user = ensureCurrentUser(currentUser);
  const { firstName, lastName, displayName, bio, publicData, privateData } =
    user?.attributes.profile || {};
  // I.e. the status is active, not pending-approval or banned
  const isUnauthorizedUser = currentUser && !isUserAuthorized(currentUser);

  const { userType } = publicData || {};
  const profileImageId = user.profileImage ? user.profileImage.id : null;
  const profileImage = image || { imageId: profileImageId };
  const userTypeConfig = userTypes.find(config => config.userType === userType);
  const isDisplayNameIncluded = userTypeConfig?.defaultUserFields?.displayName !== false;
  // ProfileSettingsForm decides if it's allowed to show the input field.
  const displayNameMaybe = isDisplayNameIncluded && displayName ? { displayName } : {};

  const profileSettingsForm = user.id ? (
    <ProfileSettingsForm
      className={css.form}
      currentUser={currentUser}
      initialValues={{
        firstName,
        lastName,
        ...displayNameMaybe,
        bio,
        profileImage: user.profileImage,
        ...initialValuesForUserFields(publicData, 'public', userType, userFields),
        showCollectionValues: publicData?.[SHOW_VALUES_KEY] === true,
        keepCapeswapValues: privateData?.[KEEP_ALL_UPDATED_KEY] === true,
        showNameOnBoards: publicData?.[SHOW_NAME_KEY] === true,
      }}
      profileImage={profileImage}
      onImageUpload={e => onImageUploadHandler(e, onImageUpload)}
      uploadInProgress={uploadInProgress}
      updateInProgress={updateInProgress}
      uploadImageError={uploadImageError}
      updateProfileError={updateProfileError}
      onSubmit={values => handleSubmit(values, userType)}
      marketplaceName={config.marketplaceName}
      userFields={publicUserFields}
      userTypeConfig={userTypeConfig}
    />
  ) : null;

  const title = intl.formatMessage({ id: 'ProfileSettingsPage.title' });

  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);

  return (
    <Page className={css.root} title={title} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn
        topbar={
          <>
            <TopbarContainer />
            <UserNav
              currentPage="ProfileSettingsPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        footer={<FooterContainer />}
      >
        <div className={css.content}>
          <div className={css.headingContainer}>
            <H3 as="h1" className={css.heading}>
              <FormattedMessage id="ProfileSettingsPage.heading" />
            </H3>

            <ViewProfileLink userUUID={user?.id?.uuid} isUnauthorizedUser={isUnauthorizedUser} />
          </div>
          {profileSettingsForm}
          {/* CapeSwap Shop makeover (22 features, 16): banner, notice and pinned listings */}
          <ShopMakeoverSettings />
          {/* CapeSwap away mode (fix #34): "Away until [date]" */}
          <AwaySettings currentUser={currentUser} />
          {/* CapeSwap Verified collector links (22 features, 2) */}
          <VerifiedLinksSettings />
          {/* CapeSwap Block (22 features, 5): the people this member blocked */}
          <BlockedPeople />
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

const mapStateToProps = state => {
  const { currentUser } = state.user;
  const {
    image,
    uploadImageError,
    uploadInProgress,
    updateInProgress,
    updateProfileError,
  } = state.ProfileSettingsPage;
  return {
    currentUser,
    image,
    scrollingDisabled: isScrollingDisabled(state),
    updateInProgress,
    updateProfileError,
    uploadImageError,
    uploadInProgress,
  };
};

const mapDispatchToProps = dispatch => ({
  onImageUpload: data => dispatch(uploadImage(data)),
  onUpdateProfile: data => dispatch(updateProfile(data)),
  onSyncShownValues: showValues => dispatch(syncShownValuesForOwnCollection(showValues)),
});

const ProfileSettingsPage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(ProfileSettingsPageComponent);

export default ProfileSettingsPage;
