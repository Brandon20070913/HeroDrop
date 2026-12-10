import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { approvedLinksOf } from '../../util/capeswapSafetyCore';
import configFeatures22 from '../../config/configFeatures22';

import css from './CapeSwapSafety.module.css';

const IconVerified = () => (
  <svg className={css.verifiedIcon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <circle cx="10" cy="10" r="9" fill="currentColor" />
    <path
      d="M6 10.4l2.6 2.6L14 7.6"
      fill="none"
      stroke="#fff"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * CapeSwap Verified collector links (22 features, 2): "Verified Instagram @handle" on a
 * seller's profile. Only links the CapeSwap team approved show; they are read from the
 * seller's user metadata, which only CapeSwap can write.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the profile's user
 * @returns {JSX.Element|null}
 */
const VerifiedLinks = props => {
  const { user } = props;
  const intl = useIntl();
  const isOn = useFeature22('verifiedLinks');
  const links = isOn
    ? approvedLinksOf(user?.attributes?.profile?.metadata, configFeatures22.linkPlatforms)
    : [];
  if (links.length === 0) {
    return null;
  }
  return (
    <ul
      className={css.verifiedLinks}
      aria-label={intl.formatMessage({ id: 'HeroDrop.safety.links.listLabel' })}
    >
      {links.map(link => {
        const platform = intl.formatMessage({
          id: `HeroDrop.safety.links.platform.${link.platform}`,
        });
        const handle = `@${link.handle}`;
        return (
          <li key={link.platform} className={css.verifiedLink}>
            <IconVerified />
            <span>
              <FormattedMessage
                id="HeroDrop.safety.links.verified"
                values={{
                  platform,
                  handle: link.url ? (
                    <a href={link.url} target="_blank" rel="nofollow noopener noreferrer">
                      {handle}
                    </a>
                  ) : (
                    handle
                  ),
                }}
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
};

export default VerifiedLinks;
