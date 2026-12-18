import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';
import { Link } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import { isPremiumOn } from '../../../../util/heroDropPremium';
import {
  eventsToShow,
  isWebLink,
  newsToShow,
  todayInHomeTimeZone,
} from '../../../../util/capeswapHomeSections';
import configHomeSections from '../../../../config/configHomeSections';
import { NamedLink } from '../../../../components';

import { HomeHeading, homeSectionCss } from '../HomeSectionParts/HomeSectionParts';
import {
  formatBuyingOpens,
  useBuyingClosed,
  useBuyingOpens,
} from '../../../../util/capeswapLaunchMode';
import css from './SectionCrew.module.css';

// A parsed day as a moment at noon UTC, so it is the same day in every time zone
const momentOf = day => new Date(Date.UTC(day.year, day.month - 1, day.day, 12));

const formatDay = (intl, day, options) =>
  intl.formatDate(momentOf(day), { ...options, timeZone: 'UTC' });

/**
 * The days of an event, for example "Wed, Jan 20, 2027" or "Jan 20 – 22, 2027".
 *
 * @param {Object} intl react-intl
 * @param {Object} start the first day, parsed
 * @param {Object} end the last day, parsed
 * @returns {string}
 */
export const dayRangeText = (intl, start, end) => {
  if (start.text === end.text) {
    return formatDay(intl, start, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
  const options = { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' };
  try {
    const format = new Intl.DateTimeFormat(intl.locale, options);
    if (typeof format.formatRange === 'function') {
      return format.formatRange(momentOf(start), momentOf(end));
    }
  } catch (e) {
    // The plain form below
  }
  return `${formatDay(intl, start, options)} – ${formatDay(intl, end, options)}`;
};

// The round badge with the month and the day
const DateBadge = ({ day, intl }) => (
  <span className={css.badge} aria-hidden="true">
    <span className={css.badgeMonth}>{formatDay(intl, day, { month: 'short' })}</span>
    <span className={css.badgeDay}>{day.day}</span>
  </span>
);

const EventsColumn = props => {
  const { intl, mounted, isAuthenticated, discordLink, events } = props;
  return (
    <div className={css.column}>
      <h3 className={css.columnTitle}>
        <FormattedMessage id="HeroDrop.homeSections.crew.events.title" />
      </h3>

      {/* Waits for the browser: the page from the server may not know who is signed in */}
      <div className={css.invite} aria-busy={!mounted}>
        {!mounted ? null : isAuthenticated ? (
          <>
            <p className={css.inviteText}>
              <FormattedMessage id="HeroDrop.homeSections.crew.events.signedInText" />
            </p>
            {isWebLink(discordLink) ? (
              <a
                className={css.inviteButton}
                href={discordLink.trim()}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={intl.formatMessage({
                  id: 'HeroDrop.homeSections.crew.events.discordLabel',
                })}
              >
                <FormattedMessage id="HeroDrop.homeSections.crew.events.discord" />
              </a>
            ) : null}
          </>
        ) : (
          <>
            <p className={css.inviteText}>
              <FormattedMessage id="HeroDrop.homeSections.crew.events.signedOutText" />
            </p>
            <NamedLink name="SignupPage" className={css.inviteButton}>
              <FormattedMessage id="HeroDrop.homeSections.crew.events.signUp" />
            </NamedLink>
          </>
        )}
      </div>

      {events.length > 0 ? (
        <ul className={css.events} role="list">
          {events.map(event => (
            <li key={`${event.start.text}-${event.name}`} className={css.event}>
              <DateBadge day={event.start} intl={intl} />
              <span className={css.eventWords}>
                <span className={css.eventDays}>{dayRangeText(intl, event.start, event.end)}</span>
                <span className={css.eventName}>{event.name}</span>
                <span
                  className={classNames(css.eventStatus, {
                    [css.eventStatusPast]: !event.isUpcoming,
                  })}
                >
                  {event.isUpcoming ? (
                    <FormattedMessage id="HeroDrop.homeSections.crew.events.upcoming" />
                  ) : (
                    <FormattedMessage id="HeroDrop.homeSections.crew.events.past" />
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={css.empty}>
          <FormattedMessage id="HeroDrop.homeSections.crew.events.none" />
        </p>
      )}
    </div>
  );
};

const NewsColumn = props => {
  const { intl, news } = props;
  return (
    <div className={css.column}>
      <h3 className={css.columnTitle}>
        <FormattedMessage id="HeroDrop.homeSections.crew.news.title" />
      </h3>
      <ul className={css.newsList} role="list">
        {news.map(item => (
          <li key={item.id || item.title} className={css.newsCard}>
            <span className={css.newsImageFrame}>
              {item.image ? (
                <img
                  className={css.newsImage}
                  src={item.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
            </span>
            <span className={css.newsBody}>
              <span className={css.newsDate}>
                {formatDay(intl, item.day, { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
              <h4 className={css.newsTitle}>{item.title}</h4>
              {item.preview ? <p className={css.newsPreview}>{item.preview}</p> : null}
              <Link
                className={css.readMore}
                to={item.link.trim()}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.homeSections.crew.news.readMoreLabel' },
                  { title: item.title }
                )}
              >
                <FormattedMessage id="HeroDrop.homeSections.crew.news.readMore" />
              </Link>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * CapeSwap Join the CapeSwap Crew: upcoming events at the left, CapeSwap news at the right.
 *
 * Events, news, the Discord link and how long past events stay are in
 * config/configHomeSections.js. The words around them are text keys under
 * "HeroDrop.homeSections.crew.".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.sectionId the section's id
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null}
 */
const SectionCrew = props => {
  const { sectionId = 'capeswap-crew', className } = props;
  const intl = useIntl();
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const hasLaunchAnswer = useSelector(state => !!state?.capeswapLaunchMode?.launch);
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const buyingOpensDate = formatBuyingOpens(intl, buyingOpens);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (configHomeSections.sections?.crew === false) {
    return null;
  }

  const settings = configHomeSections.crew || {};
  // CapeSwap launch switch (LAUNCH_MODE): the launch event takes its day from
  // LAUNCH_BUYING_OPENS, so the home page never names another day than "Buying opens ..."
  const launchDayEvents = (settings.events || []).map(event =>
    event?.startsWhenBuyingOpens && hasLaunchAnswer && buyingOpens
      ? { ...event, start: buyingOpens }
      : event
  );
  const events = eventsToShow(launchDayEvents, {
    today: todayInHomeTimeZone(),
    max: settings.maxEvents ?? 3,
    keepPastDays: settings.keepPastEventsDays ?? 60,
  });
  // CapeSwap launch switch (LAUNCH_MODE): the opening-day card says whether buying is open
  const launchAwareWords = item => {
    if (!item?.launchAware || !hasLaunchAnswer) {
      return item;
    }
    return buyingClosed && buyingOpensDate
      ? {
          ...item,
          title: intl.formatMessage(
            { id: 'HeroDrop.launchMode.newsCard.closedTitle' },
            { date: buyingOpensDate }
          ),
          preview: intl.formatMessage(
            { id: 'HeroDrop.launchMode.newsCard.closedPreview' },
            { date: buyingOpensDate }
          ),
        }
      : {
          ...item,
          title: intl.formatMessage({ id: 'HeroDrop.launchMode.newsCard.openTitle' }),
          preview: intl.formatMessage({ id: 'HeroDrop.launchMode.newsCard.openPreview' }),
        };
  };
  const news = newsToShow(settings.news, { premiumOn: isPremiumOn() }).map(launchAwareWords);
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
          title={<FormattedMessage id="HeroDrop.homeSections.crew.title" />}
          subtitle={<FormattedMessage id="HeroDrop.homeSections.crew.subtitle" />}
        />
        <div className={classNames(css.columns, { [css.columnsOne]: news.length === 0 })}>
          <EventsColumn
            intl={intl}
            mounted={mounted}
            isAuthenticated={isAuthenticated}
            discordLink={settings.discordLink}
            events={events}
          />
          {news.length > 0 ? <NewsColumn intl={intl} news={news} /> : null}
        </div>
      </div>
    </section>
  );
};

export default SectionCrew;
