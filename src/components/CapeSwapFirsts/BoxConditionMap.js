import React, { useState } from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { cleanBoxFlaws } from '../../util/capeswapFirstsCore';
import { categoryHasBox } from '../../util/capeswapCondition';

import Modal from '../Modal/Modal';
import ResponsiveImage from '../ResponsiveImage/ResponsiveImage';
import BoxDrawing from './BoxDrawing';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Box Condition Map (1) on the listing page.
 *
 * - BoxFlawsSummary, next to the price: "Box: 2 flaws" (a link down to the map) or
 *   "Box: no flaws marked".
 * - BoxConditionMap, the section: the seller's box drawing with numbered dots, in reading
 *   order. Each dot is a button ("Flaw 1, dent, front. See photo 4.") that opens that photo
 *   large, with the flaw type and the seller's note.
 *
 * Both show only while the feature is on, and only for what the seller saved.
 */

export const BOX_MAP_ANCHOR = 'box-condition';

const flawsOf = (publicData, imageCount) =>
  cleanBoxFlaws(publicData?.boxFlaws, {
    maxDots: configFirsts.boxMapMaxDots,
    noteMax: configFirsts.boxMapNoteMaxLength,
    imageCount,
  });

/**
 * "Box: 2 flaws" or "Box: no flaws marked", next to the price.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @returns {JSX.Element|null}
 */
export const BoxFlawsSummary = ({ listing }) => {
  const isOn = useFirst('boxMap');
  if (!isOn || !listing) {
    return null;
  }
  const publicData = listing.attributes?.publicData || {};
  // An item without a box (comics): no box map, even one saved earlier
  if (!categoryHasBox(publicData)) {
    return null;
  }
  const flaws = flawsOf(publicData, (listing.images || []).length);
  if (flaws.length > 0) {
    return (
      <p className={css.boxSummary}>
        <a className={css.boxSummaryLink} href={`#${BOX_MAP_ANCHOR}`}>
          <FormattedMessage
            id="HeroDrop.firsts.boxMap.summaryFlaws"
            values={{ count: flaws.length }}
          />
        </a>
      </p>
    );
  }
  return publicData.boxNoFlaws === true ? (
    <p className={css.boxSummary}>
      <FormattedMessage id="HeroDrop.firsts.boxMap.summaryNone" />
    </p>
  ) : null;
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing with its images
 * @param {Function} props.onManageDisableScrolling for the photo window
 * @returns {JSX.Element|null}
 */
const BoxConditionMap = props => {
  const { listing, onManageDisableScrolling } = props;
  const intl = useIntl();
  const isOn = useFirst('boxMap');
  const [openIndex, setOpenIndex] = useState(null);
  if (!isOn || !listing) {
    return null;
  }
  const images = listing.images || [];
  // An item without a box (comics): no box map, even one saved earlier
  if (!categoryHasBox(listing.attributes?.publicData)) {
    return null;
  }
  const flaws = flawsOf(listing.attributes?.publicData, images.length);
  if (flaws.length === 0) {
    return null;
  }
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.firsts.boxMap.${id}` }, values);

  const dots = flaws.map((flaw, i) => {
    const number = i + 1;
    const values = {
      number,
      type: t(`typeInSentence.${flaw.type}`),
      face: t(`faceInSentence.${flaw.face}`),
      photo: flaw.imageIndex != null ? flaw.imageIndex + 1 : null,
    };
    return {
      key: `${i}`,
      face: flaw.face,
      x: flaw.x,
      y: flaw.y,
      number,
      label: t(flaw.imageIndex != null ? 'dotAria' : 'dotAriaNoPhoto', values),
      onClick: () => setOpenIndex(i),
    };
  });

  const open = openIndex != null ? flaws[openIndex] : null;
  const openImage = open && open.imageIndex != null ? images[open.imageIndex] : null;

  return (
    <section id={BOX_MAP_ANCHOR} className={css.boxMap} aria-labelledby="capeswapBoxMapTitle">
      <h2 id="capeswapBoxMapTitle" className={css.boxMapTitle}>
        <FormattedMessage id="HeroDrop.firsts.boxMap.sectionTitle" />
      </h2>
      <p className={css.boxMapIntro}>
        <FormattedMessage id="HeroDrop.firsts.boxMap.sectionIntro" />
      </p>
      <BoxDrawing dots={dots} drawingLabel={t('drawingLabel')} className={css.boxMapDrawing} />
      <ol className={css.boxMapList}>
        {flaws.map((flaw, i) => (
          <li key={i}>
            <FormattedMessage
              id="HeroDrop.firsts.boxMap.listItem"
              values={{
                number: i + 1,
                type: t(`type.${flaw.type}`),
                face: t(`faceInSentence.${flaw.face}`),
              }}
            />
            {flaw.note ? ` ${flaw.note}` : null}
          </li>
        ))}
      </ol>

      <Modal
        id="CapeSwapBoxFlawPhoto"
        isOpen={!!open}
        onClose={() => setOpenIndex(null)}
        onManageDisableScrolling={onManageDisableScrolling}
        usePortal
      >
        {open ? (
          <div className={css.flawWindow}>
            <h2 className={css.flawWindowTitle}>
              <FormattedMessage
                id="HeroDrop.firsts.boxMap.modalTitle"
                values={{ number: openIndex + 1, type: t(`type.${open.type}`) }}
              />
            </h2>
            <p className={css.flawWindowText}>
              <FormattedMessage
                id="HeroDrop.firsts.boxMap.modalFace"
                values={{ face: t(`faceInSentence.${open.face}`) }}
              />
              {open.note ? ` ${open.note}` : null}
            </p>
            {openImage ? (
              <div className={css.flawPhoto}>
                <ResponsiveImage
                  rootClassName={css.flawPhotoImage}
                  image={openImage}
                  variants={['scaled-large', 'scaled-xlarge']}
                  sizes="(max-width: 767px) 100vw, 640px"
                  alt={t('photoAlt', {
                    photo: open.imageIndex + 1,
                    type: t(`typeInSentence.${open.type}`),
                  })}
                />
              </div>
            ) : (
              <p className={css.flawWindowText}>
                <FormattedMessage id="HeroDrop.firsts.boxMap.noPhoto" />
              </p>
            )}
          </div>
        ) : null}
      </Modal>
    </section>
  );
};

export default BoxConditionMap;
