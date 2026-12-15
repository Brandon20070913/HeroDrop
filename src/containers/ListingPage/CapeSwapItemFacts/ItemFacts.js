import React from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { BOX, CONTENTS, FLAWS, categoryHasBox, missingText } from '../../../util/capeswapCondition';
import GradingGuideLink from '../../../components/CapeSwapTrust/GradingGuideLink';

import css from './ItemFacts.module.css';

const clean = (value, allowed) => (allowed.includes(value) ? value : null);

/**
 * CapeSwap on the listing page: the seller's condition answers and line (Condition in 3 taps),
 * and what's in the box (What's in the box), when the listing has them. Nothing shows
 * otherwise.
 *
 * CapeSwap trust rebuild (1-2): with hideCondition, only "What's in the box" shows. The
 * condition card under the title has the condition answers and line.
 *
 * @param {Object} props
 * @param {Object} props.publicData the listing's public data
 * @param {boolean?} props.hideCondition leave the condition answers and line out
 */
const ItemFacts = ({ publicData = {}, hideCondition = false }) => {
  // An item without a box (comics) shows no box answer, even one saved earlier
  const box = hideCondition || !categoryHasBox(publicData) ? null : clean(publicData.box, BOX);
  const contents = hideCondition ? null : clean(publicData.contents, CONTENTS);
  const flaws = hideCondition ? null : clean(publicData.flaws, FLAWS);
  const line =
    !hideCondition && typeof publicData.conditionNote === 'string'
      ? publicData.conditionNote.trim()
      : '';
  const boxContents = publicData.boxContents;
  const items = Array.isArray(boxContents?.items)
    ? boxContents.items.filter(i => i && typeof i.name === 'string' && i.name.trim())
    : [];

  const hasCondition = !!(box || contents || flaws || line);
  if (!hasCondition && items.length === 0) {
    return null;
  }
  const missing = missingText(items);

  return (
    <section className={css.root} aria-labelledby="capeswapItemFactsTitle">
      {/* With the condition card on, the section is only "What's in the box" */}
      <h2 id="capeswapItemFactsTitle" className={css.title}>
        <FormattedMessage
          id={hideCondition ? 'HeroDrop.itemFacts.inTheBox' : 'HeroDrop.itemFacts.title'}
        />
      </h2>
      {line ? <p className={css.line}>{line}</p> : null}
      {box || contents || flaws ? (
        <ul className={css.facts}>
          {box ? (
            <li className={css.fact}>
              <span className={css.factLabel}>
                <FormattedMessage id="HeroDrop.itemFacts.box" />
              </span>
              <FormattedMessage id={`HeroDrop.condition.box.${box}`} />
            </li>
          ) : null}
          {contents ? (
            <li className={css.fact}>
              <span className={css.factLabel}>
                <FormattedMessage id="HeroDrop.itemFacts.contents" />
              </span>
              <FormattedMessage id={`HeroDrop.condition.contents.${contents}`} />
            </li>
          ) : null}
          {flaws ? (
            <li className={css.fact}>
              <span className={css.factLabel}>
                <FormattedMessage id="HeroDrop.itemFacts.flaws" />
              </span>
              <FormattedMessage id={`HeroDrop.condition.flaws.${flaws}`} />
            </li>
          ) : null}
        </ul>
      ) : null}
      {/* CapeSwap trust rebuild (2-2): what the grades mean */}
      {hasCondition ? (
        <GradingGuideLink className={css.guideLink} categoryId={publicData.categoryLevel1} />
      ) : null}

      {items.length > 0 ? (
        <>
          {hideCondition ? null : (
            <h3 className={css.subTitle}>
              <FormattedMessage id="HeroDrop.itemFacts.inTheBox" />
            </h3>
          )}
          <p className={css.summary}>
            {missing ? (
              <FormattedMessage id="HeroDrop.itemFacts.missing" values={{ items: missing }} />
            ) : (
              <FormattedMessage id="HeroDrop.itemFacts.complete" />
            )}
          </p>
          <ul className={css.contents}>
            {items.map((item, i) => (
              <li key={`${item.name}-${i}`} className={css.contentItem}>
                <span className={css.mark} aria-hidden="true">
                  {item.have === false ? '–' : '✓'}
                </span>
                <span className={item.have === false ? css.missing : null}>
                  {item.count > 1 ? `${item.count} × ${item.name}` : item.name}
                  {item.have === false ? (
                    <span className={css.srOnly}>
                      {' '}
                      <FormattedMessage id="HeroDrop.itemFacts.missingOne" />
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <p className={css.note}>
            <FormattedMessage id="HeroDrop.itemFacts.confirmedBySeller" />
          </p>
        </>
      ) : null}
    </section>
  );
};

export default ItemFacts;
