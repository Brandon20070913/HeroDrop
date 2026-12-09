import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import classNames from 'classnames';

import { useConfiguration } from '../../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { formatSellerName } from '../../../../util/heroDropListing';
import { isWebLink } from '../../../../util/capeswapHomeSections';
import configHomeSections from '../../../../config/configHomeSections';
import { Avatar, NamedLink, UserBadges } from '../../../../components';

import { HomeHeading, homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import { loadFoundingSellers } from './foundingSellers';
import css from './SectionFoundingSellers.module.css';

/**
 * CapeSwap Founding sellers (fix #9 of the "50 fixes" job): real seller shops, each with the
 * seller's picture, name, the Trusted Seller seal when earned and the number of live listings,
 * and a "Join our Discord" link.
 *
 * Nothing shows until at least 4 sellers have 3 or more live listings each (the numbers are in
 * config/configHomeSections.js, foundingSellers). Every number is counted from the live
 * listings: nothing is made up. The Discord link is the crew one (crew.discordLink); it is
 * left out while that is empty.
 *
 * It looks the sellers up once the page runs in the browser, so the home page itself is not
 * slower.
 *
 * @component
 * @param {Object} props
 * @param {string} props.sectionId id of the section
 * @param {string?} props.className more style rules
 * @param {Function?} props.load for tests: finds the sellers instead of loadFoundingSellers
 * @returns {JSX.Element|null} the strip, or nothing while too few sellers qualify
 */
const SectionFoundingSellers = props => {
  const { sectionId, className, load = loadFoundingSellers } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const dispatch = useDispatch();
  const settings = configHomeSections.foundingSellers || {};
  const discordLink = configHomeSections.crew?.discordLink;
  const [sellers, setSellers] = useState([]);

  useEffect(() => {
    let current = true;
    Promise.resolve(dispatch(load(config, settings)))
      .then(found => {
        if (current && Array.isArray(found)) {
          setSellers(found);
        }
      })
      .catch(() => null);
    return () => {
      current = false;
    };
  }, []);

  if (sellers.length === 0) {
    return null;
  }

  const titleId = `${sectionId}-title`;
  return (
    <section
      id={sectionId}
      className={classNames(homeSectionCss.section, css.root, className)}
      aria-labelledby={titleId}
    >
      <div className={homeSectionCss.content}>
        <HomeHeading
          titleId={titleId}
          title={<FormattedMessage id="HeroDrop.foundingSellers.title" />}
          subtitle={<FormattedMessage id="HeroDrop.foundingSellers.subtitle" />}
        />
        <ul className={css.sellers}>
          {sellers.map(({ user, count }) => {
            const name = formatSellerName(user.attributes?.profile?.displayName);
            return (
              <li key={user.id.uuid} className={css.seller}>
                <NamedLink
                  name="ProfilePage"
                  params={{ id: user.id.uuid }}
                  className={css.card}
                  ariaLabel={intl.formatMessage(
                    { id: 'HeroDrop.foundingSellers.shopLabel' },
                    { name, count }
                  )}
                >
                  <Avatar className={css.avatar} user={user} disableProfileLink />
                  <span className={css.nameRow}>
                    <span className={css.name}>{name}</span>
                    <UserBadges user={user} size="card" showPremium={false} />
                  </span>
                  <span className={css.count}>
                    <FormattedMessage
                      id="HeroDrop.foundingSellers.liveListings"
                      values={{ count }}
                    />
                  </span>
                </NamedLink>
              </li>
            );
          })}
        </ul>
        {isWebLink(discordLink) ? (
          <div className={css.discordRow}>
            <a className={css.discord} href={discordLink} target="_blank" rel="noopener noreferrer">
              <FormattedMessage id="HeroDrop.foundingSellers.discord" />
            </a>
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default SectionFoundingSellers;
