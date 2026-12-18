import React from 'react';
import classNames from 'classnames';

import { useConfiguration } from '../../../../context/configurationContext';
import { useEstimateFormatter } from '../../../../context/displayCurrencyContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import configHomeSections from '../../../../config/configHomeSections';
import { NamedLink } from '../../../../components';

import {
  CarouselArrows,
  HomeHeading,
  SeeAllButton,
  homeSectionCss,
  useCarousel,
} from '../HomeSectionParts/HomeSectionParts';
import {
  PickCard,
  SkeletonCard,
  pickedForYouCss,
} from '../SectionPickedForYou/SectionPickedForYou';
import useFollowedListings from './useFollowedListings';
import css from './SectionFollowedSellers.module.css';

const SKELETON_CARDS = 6;
const FOLLOWING_PAGE = '/account/following';

/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): the home shelf "From sellers you follow".
 * The newest listings that can be bought from the sellers a signed-in member follows, as the
 * same cards as "Picked for you".
 *
 * It is drawn only for a signed-in member who follows at least one seller. For everyone else,
 * and while the switch is off, there is no shelf at all. The listings depend on who is signed
 * in, so they are found once the page runs in the browser; gray cards hold their place
 * meanwhile. With nothing for sale from those sellers the shelf says so in one line, and when
 * it could not load it says that, with "Try again".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionFollowedSellers = props => {
  const { sectionId = 'followed-sellers', className } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const formatEstimate = useEstimateFormatter(intl);
  const enabled = configHomeSections.sections?.followedSellers !== false;

  const { follows, isLoading, failed, listings, retry } = useFollowedListings({ enabled });
  const hasCards = !isLoading && listings.length > 0;
  const carousel = useCarousel(isLoading ? SKELETON_CARDS : listings.length);

  if (!enabled || !follows) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  const trackId = `${sectionId}-row`;
  const title = intl.formatMessage({ id: 'HeroDrop.follow.shelf.title' });

  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, className)}
      aria-labelledby={titleId}
      aria-busy={isLoading}
      data-testid="followed-sellers"
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={title}
          subtitle={<FormattedMessage id="HeroDrop.follow.shelf.subtitle" />}
          arrows={
            hasCards ? (
              <CarouselArrows carousel={carousel} label={title} controlsId={trackId} />
            ) : null
          }
        />
        {isLoading || hasCards ? (
          <ul
            id={trackId}
            ref={carousel.trackRef}
            className={classNames(homeSectionCss.track, pickedForYouCss.track)}
            role="list"
          >
            {isLoading
              ? [...Array(SKELETON_CARDS).keys()].map(i => (
                  <li key={i} className={homeSectionCss.item}>
                    <SkeletonCard />
                  </li>
                ))
              : listings.map(listing => (
                  <li key={listing.id.uuid} className={homeSectionCss.item}>
                    <PickCard
                      listing={listing}
                      intl={intl}
                      config={config}
                      formatEstimate={formatEstimate}
                    />
                  </li>
                ))}
          </ul>
        ) : failed ? (
          <p className={css.note} role="alert">
            <FormattedMessage id="HeroDrop.follow.shelf.failed" />{' '}
            <button type="button" className={css.noteButton} onClick={retry}>
              <FormattedMessage id="HeroDrop.follow.shelf.tryAgain" />
            </button>
          </p>
        ) : (
          <p className={css.note} data-testid="followed-sellers-empty">
            <FormattedMessage id="HeroDrop.follow.shelf.empty" />{' '}
            <NamedLink name="CapeSwapFollowingPage" className={css.noteLink}>
              <FormattedMessage id="HeroDrop.follow.shelf.manage" />
            </NamedLink>
          </p>
        )}
        {isLoading ? (
          <p className={homeSectionCss.visuallyHidden} role="status">
            <FormattedMessage id="HeroDrop.follow.shelf.loading" />
          </p>
        ) : hasCards ? (
          <SeeAllButton
            to={FOLLOWING_PAGE}
            ariaLabel={intl.formatMessage({ id: 'HeroDrop.follow.shelf.manageLabel' })}
          >
            <FormattedMessage id="HeroDrop.follow.shelf.manage" />
          </SeeAllButton>
        ) : null}
      </div>
    </section>
  );
};

export default SectionFollowedSellers;
