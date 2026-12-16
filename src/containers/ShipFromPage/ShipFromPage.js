import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Form as FinalForm } from 'react-final-form';

import { useConfiguration } from '../../context/configurationContext';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { ensureCurrentUser } from '../../util/data';
import { showCreateListingLinkForUser, showPaymentDetailsForUser } from '../../util/userHelpers';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../util/capeswapLabels';
import labelsCore from '../../util/capeswapLabelsCore';
import { US_REGIONS } from '../../util/capeswapShipsFrom';

import { fetchCurrentUser } from '../../ducks/user.duck';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import {
  FieldSelect,
  FieldTextInput,
  Form,
  H3,
  LayoutSideNavigation,
  Page,
  PrimaryButton,
  UserNav,
} from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './ShipFromPage.module.css';

const FIELDS = labelsCore.SHIP_FROM_FIELDS;

// The server's reasons that have their own message (HeroDrop.labels.shipFrom.failed.*)
const FAILURES = ['address-not-found', 'not-us', 'busy', 'no-answer', 'save', 'setup', 'login'];

const failureOf = answer => {
  if (answer?.error === 'login') {
    return 'login';
  }
  if (answer?.error === 'setup-needed') {
    return 'setup';
  }
  if (answer?.error === 'limit-minute' || answer?.error === 'limit-day') {
    return 'busy';
  }
  return FAILURES.includes(answer?.reason) ? answer.reason : 'no-answer';
};

// The phone is required since Dec 15, 2026 (carriers need it), so its words have new ids
const MESSAGE_IDS = {
  phoneLabel: 'HeroDrop.labels.shipFrom.phoneLabelRequired',
  phoneError: 'HeroDrop.labels.shipFrom.error.phoneRequired',
};

/**
 * The check of one field, with the same rules as the server (capeswapLabelsCore).
 */
const fieldCheck = (intl, field) => value =>
  labelsCore.isShipFromFieldOk(field, value)
    ? undefined
    : intl.formatMessage({
        id: MESSAGE_IDS[`${field}Error`] || `HeroDrop.labels.shipFrom.error.${field}`,
      });

/**
 * The "Ship from" form.
 */
const ShipFromForm = props => {
  const intl = useIntl();
  const { initialValues, onSaved } = props;
  const [failure, setFailure] = useState(null);
  const [saved, setSaved] = useState(false);

  const onSubmit = values => {
    setFailure(null);
    setSaved(false);
    const body = FIELDS.reduce((all, f) => ({ ...all, [f]: values[f] || '' }), {});
    return firstsFetch('/api/capeswap/labels/ship-from', body).then(answer => {
      if (!answer.ok) {
        setFailure(failureOf(answer));
        return null;
      }
      setSaved(true);
      onSaved();
      return null;
    });
  };

  const label = field =>
    intl.formatMessage({
      id: MESSAGE_IDS[`${field}Label`] || `HeroDrop.labels.shipFrom.${field}Label`,
    });

  return (
    <FinalForm
      onSubmit={onSubmit}
      initialValues={initialValues}
      render={({ handleSubmit, submitting, invalid }) => (
        <Form className={css.form} onSubmit={handleSubmit}>
          <FieldTextInput
            className={css.field}
            type="text"
            id="shipFrom.name"
            name="name"
            autoComplete="name"
            label={label('name')}
            validate={fieldCheck(intl, 'name')}
          />
          <FieldTextInput
            className={css.field}
            type="text"
            id="shipFrom.street1"
            name="street1"
            autoComplete="address-line1"
            label={label('street1')}
            validate={fieldCheck(intl, 'street1')}
          />
          <FieldTextInput
            className={css.field}
            type="text"
            id="shipFrom.street2"
            name="street2"
            autoComplete="address-line2"
            label={label('street2')}
            validate={fieldCheck(intl, 'street2')}
          />
          <FieldTextInput
            className={css.field}
            type="text"
            id="shipFrom.city"
            name="city"
            autoComplete="address-level2"
            label={label('city')}
            validate={fieldCheck(intl, 'city')}
          />
          <div className={css.twoFields}>
            <FieldSelect
              className={css.field}
              id="shipFrom.state"
              name="state"
              autoComplete="address-level1"
              label={label('state')}
              validate={fieldCheck(intl, 'state')}
            >
              <option value="" disabled>
                {intl.formatMessage({ id: 'HeroDrop.labels.shipFrom.statePlaceholder' })}
              </option>
              {US_REGIONS.map(r => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </FieldSelect>
            <FieldTextInput
              className={css.field}
              type="text"
              id="shipFrom.zip"
              name="zip"
              inputMode="numeric"
              autoComplete="postal-code"
              label={label('zip')}
              validate={fieldCheck(intl, 'zip')}
            />
          </div>
          <FieldTextInput
            className={css.field}
            type="tel"
            id="shipFrom.phone"
            name="phone"
            autoComplete="tel-national"
            label={label('phone')}
            validate={fieldCheck(intl, 'phone')}
          />
          <p className={css.hint}>
            <FormattedMessage id="HeroDrop.labels.shipFrom.phoneHintPrinted" />
          </p>
          <p className={css.error} role="alert">
            {failure ? (
              <FormattedMessage id={`HeroDrop.labels.shipFrom.failed.${failure}`} />
            ) : null}
          </p>
          <p className={css.saved} role="status">
            {saved ? <FormattedMessage id="HeroDrop.labels.shipFrom.saved" /> : null}
          </p>
          <PrimaryButton
            className={css.submit}
            type="submit"
            inProgress={submitting}
            disabled={invalid || submitting}
          >
            <FormattedMessage id="HeroDrop.labels.shipFrom.submit" />
          </PrimaryButton>
        </Form>
      )}
    />
  );
};

/**
 * CapeSwap labels, Build 2: Account settings > Ship from (/account/ship-from).
 *
 * The seller's private return address for CapeSwap labels. It is saved through the server,
 * which first has the label company check that it is a real United States address. It is kept
 * in the seller's account private data, which buyers can't read.
 *
 * "Not found" while CapeSwap labels are off.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router (server-side "not found")
 * @returns {JSX.Element}
 */
const ShipFromPage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const labelsOn = useCapeSwapLabels();
  const currentUser = useSelector(state => state.user.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  if (!labelsOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const user = ensureCurrentUser(currentUser);
  const saved = labelsCore.shipFromOf(user.attributes.profile.privateData);
  const initialValues = saved
    ? FIELDS.reduce((all, f) => ({ ...all, [f]: saved[f] || '' }), {})
    : { state: '' };

  const title = intl.formatMessage({ id: 'HeroDrop.labels.shipFrom.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);
  const { showPayoutDetails, showPaymentMethods } = showPaymentDetailsForUser(config, currentUser);

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <LayoutSideNavigation
        topbar={
          <>
            <TopbarContainer
              desktopClassName={css.desktopTopbar}
              mobileClassName={css.mobileTopbar}
            />
            <UserNav currentPage="ShipFromPage" showManageListingsLink={showManageListingsLink} />
          </>
        }
        sideNav={null}
        useAccountSettingsNav
        accountSettingsNavProps={{
          currentPage: 'ShipFromPage',
          showPaymentMethods,
          showPayoutDetails,
        }}
        footer={<FooterContainer />}
        intl={intl}
      >
        <div className={css.content}>
          <H3 as="h1">
            <FormattedMessage id="HeroDrop.labels.shipFrom.heading" />
          </H3>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.labels.shipFrom.introPrinted" />
          </p>
          {user.id ? (
            <ShipFromForm
              initialValues={initialValues}
              onSaved={() =>
                Promise.resolve(dispatch(fetchCurrentUser({ enforce: true }))).catch(() => null)
              }
            />
          ) : null}
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

export default ShipFromPage;
