import React, { useEffect, useState } from 'react';
import classNames from 'classnames';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirsts } from '../../util/capeswapFirsts';
import { trustLevelOf, trustPartsOf } from '../../util/capeswapTrustLevel';
import { createSlug } from '../../util/urlHelpers';
import { types as sdkTypes } from '../../util/sdkLoader';

import NamedLink from '../NamedLink/NamedLink';

import css from './BoostTrust.module.css';

const { UUID } = sdkTypes;

/**
 * "Trust level 3 of 6" with its bar.
 *
 * @component
 * @param {Object} props
 * @param {{ done: number, total: number }} props.level
 * @param {string?} props.className
 * @returns {JSX.Element}
 */
export const TrustLevelBar = props => {
  const { level, className } = props;
  const intl = useIntl();
  const text = intl.formatMessage({ id: 'HeroDrop.boostTrust.level' }, level);
  const percent = level.total > 0 ? Math.round((level.done / level.total) * 100) : 0;
  return (
    <div className={classNames(css.level, className)}>
      <p className={css.levelText}>{text}</p>
      <div
        className={css.bar}
        role="progressbar"
        aria-label={text}
        aria-valuemin={0}
        aria-valuemax={level.total}
        aria-valuenow={level.done}
      >
        <span className={css.barFill} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
};

/**
 * The listing's own private data (the return fingerprint is kept there), read with the
 * seller's account. The public listing on the item page doesn't carry it.
 */
const useOwnPrivateData = (uuid, wanted) => {
  const dispatch = useDispatch();
  const [privateData, setPrivateData] = useState(null);
  useEffect(() => {
    if (!wanted || !uuid) {
      return undefined;
    }
    let active = true;
    dispatch((d, getState, sdk) =>
      sdk?.ownListings
        ? sdk.ownListings.show({ id: new UUID(uuid), 'fields.listing': ['privateData'] })
        : Promise.resolve(null)
    )
      .then(res => {
        if (active) {
          setPrivateData(res?.data?.data?.attributes?.privateData || {});
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [dispatch, uuid, wanted]);
  return privateData;
};

/**
 * CapeSwap Boost trust (fix #28): on the seller's own listing, the trust parts that fit this
 * item, "Trust level 3 of 6", and a link to each part that isn't done yet. All of them are
 * optional, except where a part's own rule says otherwise (then it says "required").
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const BoostTrust = props => {
  const { listing, listingFields, className } = props;
  const firsts = useFirsts();
  const listingId = listing?.id;
  const privateData = useOwnPrivateData(listingId?.uuid, !!firsts.returnFingerprint);
  const withPrivate = privateData
    ? { ...listing, attributes: { ...listing.attributes, privateData } }
    : listing;
  const parts = trustPartsOf(withPrivate, { firsts, listingFields });
  if (!listingId || parts.length === 0) {
    return null;
  }
  const level = trustLevelOf(parts);
  const missing = parts.filter(p => !p.done);
  const editParams = tab => ({
    id: listingId.uuid,
    slug: createSlug(listing.attributes?.title || ''),
    type: 'edit',
    tab,
  });

  return (
    <section className={classNames(css.root, className)} aria-labelledby="boost-trust-title">
      <h2 id="boost-trust-title" className={css.title}>
        <FormattedMessage id="HeroDrop.boostTrust.title" />
      </h2>
      <TrustLevelBar level={level} />
      {missing.length === 0 ? (
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.boostTrust.allDone" />
        </p>
      ) : (
        <>
          <p className={css.note}>
            <FormattedMessage id="HeroDrop.boostTrust.intro" />
          </p>
          <ul className={css.list}>
            {missing.map(part => (
              <li key={part.id}>
                <NamedLink
                  className={css.link}
                  name="EditListingPage"
                  params={editParams(part.tab)}
                >
                  <FormattedMessage id={`HeroDrop.boostTrust.part.${part.id}`} />
                </NamedLink>
                {part.required ? (
                  <span className={css.required}>
                    {' '}
                    <FormattedMessage id="HeroDrop.boostTrust.required" />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

export default BoostTrust;
