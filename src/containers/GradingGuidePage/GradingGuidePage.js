import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { GRADES, isTrustSwitchOn } from '../../util/capeswapGrades';
import { BOX } from '../../util/capeswapCondition';
import configCapeSwapGradingGuide from '../../config/configCapeSwapGradingGuide';

import { Page, LayoutSingleColumn } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './GradingGuidePage.module.css';

// What each grade allows (up to 3 lines) and its example photos (3 spots)
const ALLOWED_LINES = [1, 2, 3];
const PHOTO_SPOTS = [1, 2, 3];
// The rows of the "Professionally graded items" table
const GRADED_ROWS = ['company', 'score', 'cert'];

const hasMessage = (intl, id) => typeof intl.messages?.[id] === 'string';

// The tab in the address (?category=comics), or the first tab
export const tabFromSearch = (search, tabs) => {
  const wanted = new URLSearchParams(search || '').get('category');
  return tabs.find(t => t.id === wanted) || tabs[0];
};

/**
 * One example photo spot: the owner's photo, or an empty frame with its label until a photo is
 * added (configCapeSwapGradingGuide.js, "photos").
 */
const PhotoSpot = ({ src, label, gradeName }) => {
  const intl = useIntl();
  return (
    <figure className={css.photo}>
      {src ? (
        <img
          className={css.photoImage}
          src={src}
          alt={intl.formatMessage(
            { id: 'HeroDrop.gradingGuide.photoAlt' },
            { grade: gradeName, label }
          )}
          loading="lazy"
          width="300"
          height="300"
        />
      ) : (
        <div className={css.photoEmpty}>
          <FormattedMessage id="HeroDrop.gradingGuide.photoToCome" />
        </div>
      )}
      <figcaption className={css.photoLabel}>{label}</figcaption>
    </figure>
  );
};

/**
 * One of the five grades: its name, "Grade 5 of 5", its definition, what it allows on this tab
 * and its 3 example photos.
 */
const GradeCard = ({ tabId, grade, index }) => {
  const intl = useIntl();
  const name = intl.formatMessage({ id: `HeroDrop.grades.${grade}.name` });
  const keyOf = part => `HeroDrop.gradingGuide.${tabId}.${grade}.${part}`;
  const allowed = ALLOWED_LINES.map(n => keyOf(`allowed${n}`)).filter(id => hasMessage(intl, id));
  const photos = configCapeSwapGradingGuide.photos?.[`${tabId}.${grade}`] || [];
  const headingId = `grade-${grade}`;
  return (
    <section className={css.grade} aria-labelledby={headingId}>
      <div className={css.gradeHead}>
        <h3 id={headingId} className={css.gradeName}>
          {name}
        </h3>
        <span className={css.gradeStep}>
          <FormattedMessage
            id="HeroDrop.gradingGuide.gradeOf"
            values={{ number: `${GRADES.length - index}`, total: `${GRADES.length}` }}
          />
        </span>
      </div>
      <p className={css.definition}>
        <FormattedMessage id={`HeroDrop.grades.${grade}.definition`} />
      </p>
      {allowed.length > 0 ? (
        <ul className={css.allowed}>
          {allowed.map(id => (
            <li key={id}>
              <FormattedMessage id={id} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className={css.photos}>
        {PHOTO_SPOTS.map((n, i) => {
          const labelId = keyOf(`photo${n}`);
          const label = hasMessage(intl, labelId) ? intl.formatMessage({ id: labelId }) : null;
          return label ? (
            <PhotoSpot
              key={n}
              src={typeof photos[i] === 'string' && photos[i] ? photos[i] : null}
              label={label}
              gradeName={name}
            />
          ) : null;
        })}
      </div>
    </section>
  );
};

/**
 * CapeSwap trust rebuild (2-2): the condition grading guide, at /grading-guide.
 *
 * At the top, the rule "Not sure between two grades? Pick the lower one". Then category tabs,
 * and for the chosen category the five grades with what each allows and 3 example photos.
 * Then how the box is shown, and how professionally graded items are shown.
 *
 * The tabs, which of them are drafts and the example photos are in
 * config/configCapeSwapGradingGuide.js. "?category=<tab id>" opens a tab. The page is not
 * found while its switch (gradingGuide in configCapeSwapTrust.js) is off.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router, for the "not found" status
 * @returns {JSX.Element}
 */
const GradingGuidePage = props => {
  const { staticContext } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const location = useLocation();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const tabs = configCapeSwapGradingGuide.tabs || [];
  const [tab, setTab] = useState(() => tabFromSearch(location?.search, tabs));

  if (!isTrustSwitchOn('gradingGuide') || !tab) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const title = intl.formatMessage(
    { id: 'HeroDrop.gradingGuide.pageTitle' },
    { marketplaceName: config.marketplaceName }
  );
  const description = intl.formatMessage({ id: 'HeroDrop.gradingGuide.pageDescription' });
  const tabName = id => intl.formatMessage({ id: `HeroDrop.gradingGuide.tab.${id}` });
  const tabNoteId = `HeroDrop.gradingGuide.tabNote.${tab.id}`;

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <span className={css.eyebrow}>
              <FormattedMessage id="HeroDrop.gradingGuide.eyebrow" />
            </span>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.gradingGuide.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.gradingGuide.lead" />
            </p>
          </header>

          <section className={css.rule} aria-labelledby="grading-guide-rule">
            <h2 id="grading-guide-rule" className={css.ruleTitle}>
              <FormattedMessage id="HeroDrop.gradingGuide.rule.title" />
            </h2>
            <p className={css.ruleText}>
              <FormattedMessage id="HeroDrop.gradingGuide.rule.text" />
            </p>
          </section>

          <section className={css.card} aria-labelledby="grading-guide-grades">
            <h2 id="grading-guide-grades" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.gradingGuide.gradesTitle" />
            </h2>
            <div
              className={css.tabs}
              role="group"
              aria-label={intl.formatMessage({ id: 'HeroDrop.gradingGuide.tabsLabel' })}
            >
              {tabs.map(t => (
                <button
                  key={t.id}
                  type="button"
                  className={classNames(css.tab, { [css.tabActive]: t.id === tab.id })}
                  aria-pressed={t.id === tab.id}
                  onClick={() => setTab(t)}
                >
                  {tabName(t.id)}
                  {t.draft ? (
                    <span className={css.draftTag}>
                      <FormattedMessage id="HeroDrop.gradingGuide.draftTag" />
                    </span>
                  ) : null}
                </button>
              ))}
            </div>

            <div className={css.tabBody} aria-live="polite">
              <p className={css.tabHeading}>
                <strong>{tabName(tab.id)}</strong>
                {hasMessage(intl, tabNoteId) ? (
                  <>
                    {' '}
                    <FormattedMessage id={tabNoteId} />
                  </>
                ) : null}
              </p>
              {tab.draft ? (
                <p className={css.draftNote}>
                  <FormattedMessage id="HeroDrop.gradingGuide.draftNote" />
                </p>
              ) : null}
              {GRADES.map((grade, index) => (
                <GradeCard key={`${tab.id}-${grade}`} tabId={tab.id} grade={grade} index={index} />
              ))}
            </div>
          </section>

          <section className={css.card} aria-labelledby="grading-guide-box">
            <h2 id="grading-guide-box" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.gradingGuide.box.title" />
            </h2>
            <p className={css.cardText}>
              <FormattedMessage id="HeroDrop.gradingGuide.box.text" />
            </p>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.gradingGuide.box.headBox" />
                  </th>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.gradingGuide.box.headMeans" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {BOX.map(box => (
                  <tr key={box}>
                    <th scope="row">
                      <FormattedMessage id={`HeroDrop.condition.box.${box}`} />
                    </th>
                    <td>
                      <FormattedMessage id={`HeroDrop.gradingGuide.box.means.${box}`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={css.card} aria-labelledby="grading-guide-graded">
            <h2 id="grading-guide-graded" className={css.cardTitle}>
              <FormattedMessage id="HeroDrop.gradingGuide.graded.title" />
            </h2>
            <p className={css.cardText}>
              <FormattedMessage id="HeroDrop.gradingGuide.graded.text" />
            </p>
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.gradingGuide.graded.headEnters" />
                  </th>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.gradingGuide.graded.headExample" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {GRADED_ROWS.map(row => (
                  <tr key={row}>
                    <th scope="row">
                      <FormattedMessage id={`HeroDrop.gradingGuide.graded.${row}.label`} />
                    </th>
                    <td>
                      <FormattedMessage id={`HeroDrop.gradingGuide.graded.${row}.example`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default GradingGuidePage;
