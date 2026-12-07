import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { parse } from '../../util/urlHelpers';
import { fetchAiFeatures } from '../../util/capeswapAi';
import { postJson } from '../../util/capeswapOneTap';
import {
  saveShop,
  skipShopSetup,
  shopOf,
  plainBio,
  MAX_BIO,
  SHIP_DAYS,
  SHOP_PRIVATE_KEY,
  FROM_NEW_LISTING,
} from '../../util/capeswapShop';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  AiLabel,
  StatusLine,
  ChoicePills,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapShopSetupPage.module.css';

const MAX_SENTENCE = 200;

/**
 * Pills that can each be on or off (what the seller sells).
 */
const ToggleChips = ({ legend, options, chosen, onToggle }) => (
  <fieldset className={oneTap.choiceGroup}>
    <legend className={oneTap.choiceLegend}>{legend}</legend>
    <div className={oneTap.choices}>
      {options.map(o => (
        <PillButton
          key={o.id}
          type="button"
          variant="quiet"
          small
          selected={chosen.includes(o.id)}
          aria-pressed={chosen.includes(o.id)}
          onClick={() => onToggle(o.id)}
        >
          {o.label}
        </PillButton>
      ))}
    </div>
  </fieldset>
);

/**
 * CapeSwap feature 17: Shop set up in 1 minute. Three questions and an optional sentence; the AI
 * drafts a shop bio and the answers become the shipping and returns defaults buyers see. The
 * seller confirms or edits, then saves. Skippable. Links to payouts, never changes them.
 */
const CapeSwapShopSetupPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const location = useLocation();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const currentUser = useSelector(state => state.user?.currentUser);
  const fromNewListing = parse(location?.search || '').from === FROM_NEW_LISTING;

  const universeField = (config.listing?.listingFields || []).find(f => f.key === 'universe');
  const universeOptions = (universeField?.enumOptions || []).map(o => ({
    id: `${o.option}`,
    label: o.label,
  }));
  const categoryOptions = (config.categoryConfiguration?.categories || []).map(c => ({
    id: c.id,
    label: c.name,
  }));

  const [on, setOn] = useState(null);
  const [universes, setUniverses] = useState([]);
  const [categories, setCategories] = useState([]);
  const [shipDays, setShipDays] = useState(null);
  const [returns, setReturns] = useState(null);
  const [sentence, setSentence] = useState('');
  const [bio, setBio] = useState('');
  const [draft, setDraft] = useState({ status: 'idle' });
  const [save, setSave] = useState({ status: 'idle' });
  const [prefilled, setPrefilled] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAiFeatures().then(f => active && setOn(!!f.shopSetup));
    return () => {
      active = false;
    };
  }, []);

  // A seller who set up before starts from what they saved
  useEffect(() => {
    if (prefilled || !currentUser?.id) {
      return;
    }
    const shop = shopOf(currentUser);
    const saved = currentUser.attributes?.profile?.privateData?.[SHOP_PRIVATE_KEY] || {};
    if (shop) {
      setShipDays(shop.shipDays);
      setReturns(shop.returns);
    }
    setUniverses(Array.isArray(saved.universes) ? saved.universes : []);
    setCategories(Array.isArray(saved.categories) ? saved.categories : []);
    setBio(currentUser.attributes?.profile?.bio || '');
    setPrefilled(true);
  }, [currentUser, prefilled]);

  const toggle = setter => id =>
    setter(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));

  const answered = universes.length + categories.length > 0 && !!shipDays && returns != null;
  const sells = [
    ...universeOptions.filter(o => universes.includes(o.id)),
    ...categoryOptions.filter(o => categories.includes(o.id)),
  ].map(o => o.label);

  const draftShop = () => {
    setDraft({ status: 'working' });
    postJson('/api/ai/shop-setup', {
      answers: { universes, categories, shipDays, returns, sentence: sentence.trim() },
    }).then(data => {
      if (data && data.ok && data.bio) {
        setBio(data.bio);
        setDraft({ status: 'ready', source: 'ai' });
      } else {
        // The AI isn't available: a plain draft the seller can change
        setBio(plainBio({ sells, shipDays }, intl));
        setDraft({ status: 'ready', source: 'plain' });
      }
    });
  };

  const saveIt = () => {
    setSave({ status: 'working' });
    dispatch(saveShop({ bio, shipDays, returns, universes, categories }))
      .then(() => setSave({ status: 'done' }))
      .catch(() => setSave({ status: 'error' }));
  };

  const skip = () => {
    setSave({ status: 'working' });
    dispatch(skipShopSetup())
      .then(() => setSave({ status: 'skipped' }))
      .catch(() => setSave({ status: 'skipped' }));
  };

  const title = intl.formatMessage(
    { id: 'HeroDrop.shopSetup.pageTitle' },
    { marketplaceName: config.marketplaceName }
  );
  const finished = save.status === 'done' || save.status === 'skipped';
  const nextLink = (
    <NamedLink
      name={fromNewListing ? 'NewListingPage' : 'ManageListingsPage'}
      className={classNames(oneTap.pill, oneTap.primary)}
    >
      <FormattedMessage
        id={fromNewListing ? 'HeroDrop.shopSetup.toFirstListing' : 'HeroDrop.shopSetup.toListings'}
      />
    </NamedLink>
  );

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.shopSetup.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.shopSetup.intro" />
            </p>
          </header>

          {finished ? (
            <OneTapCard tone="tile">
              <StatusLine>
                <FormattedMessage
                  id={
                    save.status === 'done'
                      ? 'HeroDrop.shopSetup.saved'
                      : 'HeroDrop.shopSetup.skipped'
                  }
                />
              </StatusLine>
              <Actions>
                {nextLink}
                <NamedLink name="StripePayoutPage" className={css.payoutLink}>
                  <FormattedMessage id="HeroDrop.shopSetup.payouts" />
                </NamedLink>
              </Actions>
            </OneTapCard>
          ) : on === false ? (
            <OneTapCard tone="tile">
              <StatusLine>
                <FormattedMessage id="HeroDrop.shopSetup.off" />
              </StatusLine>
              <Actions>{nextLink}</Actions>
            </OneTapCard>
          ) : on ? (
            <>
              <OneTapCard>
                <h2 className={css.step}>
                  <FormattedMessage id="HeroDrop.shopSetup.q1" />
                </h2>
                <div className={css.chipGroups}>
                  {universeOptions.length > 0 ? (
                    <ToggleChips
                      legend={intl.formatMessage({ id: 'HeroDrop.shopSetup.universes' })}
                      options={universeOptions}
                      chosen={universes}
                      onToggle={toggle(setUniverses)}
                    />
                  ) : null}
                  <ToggleChips
                    legend={intl.formatMessage({ id: 'HeroDrop.shopSetup.categories' })}
                    options={categoryOptions}
                    chosen={categories}
                    onToggle={toggle(setCategories)}
                  />
                </div>

                <h2 className={css.step}>
                  <FormattedMessage id="HeroDrop.shopSetup.q2" />
                </h2>
                <ChoicePills
                  name="capeswapShipDays"
                  legend={intl.formatMessage({ id: 'HeroDrop.shopSetup.q2Legend' })}
                  options={SHIP_DAYS.map(d => ({
                    value: d,
                    label: intl.formatMessage({ id: 'HeroDrop.shopSetup.days' }, { count: d }),
                  }))}
                  value={shipDays}
                  onChange={setShipDays}
                />

                <h2 className={css.step}>
                  <FormattedMessage id="HeroDrop.shopSetup.q3" />
                </h2>
                <ChoicePills
                  name="capeswapReturns"
                  legend={intl.formatMessage({ id: 'HeroDrop.shopSetup.q3Legend' })}
                  options={[
                    {
                      value: true,
                      label: intl.formatMessage({ id: 'HeroDrop.shopSetup.returnsYes' }),
                    },
                    {
                      value: false,
                      label: intl.formatMessage({ id: 'HeroDrop.shopSetup.returnsNo' }),
                    },
                  ]}
                  value={returns}
                  onChange={setReturns}
                />

                <label className={oneTap.fieldLabel} htmlFor="capeswapShopSentence">
                  <FormattedMessage id="HeroDrop.shopSetup.sentenceLabel" />
                </label>
                <input
                  id="capeswapShopSentence"
                  className={oneTap.textInput}
                  value={sentence}
                  maxLength={MAX_SENTENCE}
                  placeholder={intl.formatMessage({ id: 'HeroDrop.shopSetup.sentencePlaceholder' })}
                  onChange={e => setSentence(e.target.value)}
                />

                <Actions>
                  <PillButton
                    type="button"
                    onClick={draftShop}
                    disabled={!answered || draft.status === 'working'}
                  >
                    <FormattedMessage
                      id={
                        draft.status === 'working'
                          ? 'HeroDrop.shopSetup.drafting'
                          : 'HeroDrop.shopSetup.draft'
                      }
                    />
                  </PillButton>
                  <PillButton
                    type="button"
                    variant="secondary"
                    onClick={skip}
                    disabled={save.status === 'working'}
                  >
                    <FormattedMessage id="HeroDrop.shopSetup.skip" />
                  </PillButton>
                </Actions>
              </OneTapCard>

              {draft.status === 'ready' ? (
                <OneTapCard
                  title={intl.formatMessage({ id: 'HeroDrop.shopSetup.reviewTitle' })}
                  intro={intl.formatMessage({ id: 'HeroDrop.shopSetup.reviewIntro' })}
                >
                  <label className={oneTap.fieldLabel} htmlFor="capeswapShopBio">
                    <FormattedMessage id="HeroDrop.shopSetup.bioLabel" />{' '}
                    {draft.source === 'ai' ? (
                      <AiLabel>
                        <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
                      </AiLabel>
                    ) : null}
                  </label>
                  <textarea
                    id="capeswapShopBio"
                    className={css.bio}
                    rows={3}
                    maxLength={MAX_BIO}
                    value={bio}
                    onChange={e => setBio(e.target.value)}
                  />
                  <p className={css.count}>
                    <FormattedMessage
                      id="HeroDrop.shopSetup.bioCount"
                      values={{ count: bio.length, max: MAX_BIO }}
                    />
                  </p>

                  <ul className={css.defaults}>
                    <li>
                      <FormattedMessage
                        id="HeroDrop.shopSetup.defaultShipping"
                        values={{ count: shipDays }}
                      />
                    </li>
                    <li>
                      <FormattedMessage
                        id={
                          returns
                            ? 'HeroDrop.shopSetup.defaultReturnsYes'
                            : 'HeroDrop.shopSetup.defaultReturnsNo'
                        }
                      />
                    </li>
                  </ul>

                  <Actions>
                    <PillButton
                      type="button"
                      onClick={saveIt}
                      disabled={save.status === 'working' || bio.trim().length === 0}
                    >
                      <FormattedMessage
                        id={
                          save.status === 'working'
                            ? 'HeroDrop.shopSetup.saving'
                            : 'HeroDrop.shopSetup.save'
                        }
                      />
                    </PillButton>
                  </Actions>
                  {save.status === 'error' ? (
                    <StatusLine error>
                      <FormattedMessage id="HeroDrop.shopSetup.saveFailed" />
                    </StatusLine>
                  ) : null}
                </OneTapCard>
              ) : null}

              <p className={css.payoutNote}>
                <FormattedMessage id="HeroDrop.shopSetup.payoutNote" />{' '}
                <NamedLink name="StripePayoutPage" className={css.payoutLink}>
                  <FormattedMessage id="HeroDrop.shopSetup.payouts" />
                </NamedLink>
              </p>
            </>
          ) : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapShopSetupPage;
