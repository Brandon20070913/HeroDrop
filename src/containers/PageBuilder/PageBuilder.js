import React from 'react';

import { useConfiguration } from '../../context/configurationContext';
import { IconSpinner, LayoutComposer, ShopMenuBar } from '../../components/index.js';
import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer.js';
import FooterContainer from '../FooterContainer/FooterContainer.js';

import { validProps } from './Field';

import SectionBuilder from './SectionBuilder/SectionBuilder.js';
import StaticPage from './StaticPage.js';

import css from './PageBuilder.module.css';

const getMetadata = (meta, schemaType, fieldOptions) => {
  const { pageTitle, pageDescription, socialSharing } = meta;

  // pageTitle is used for <title> tag in addition to page schema for SEO
  const title = validProps(pageTitle, fieldOptions)?.content;
  // pageDescription is used for different <meta> tags in addition to page schema for SEO
  const description = validProps(pageDescription, fieldOptions)?.content;
  // Data used when the page is shared in social media services
  const openGraph = validProps(socialSharing, fieldOptions);
  // We add OpenGraph image as schema image if it exists.
  const schemaImage = openGraph?.images1200?.[0]?.url;
  const schemaImageMaybe = schemaImage ? { image: [schemaImage] } : {};
  const isArticle = ['Article', 'NewsArticle', 'TechArticle'].includes(schemaType);
  const schemaHeadlineMaybe = isArticle ? { headline: title } : {};

  // Schema for search engines (helps them to understand what this page is about)
  // http://schema.org (This template uses JSON-LD format)
  //
  // In addition to this schema data for search engines, src/components/Page/Page.js adds some extra schemas
  // Read more about schema:
  // - https://schema.org/
  // - https://developers.google.com/search/docs/advanced/structured-data/intro-structured-data
  const pageSchemaForSEO = {
    '@context': 'http://schema.org',
    '@type': schemaType || 'WebPage',
    description: description,
    name: title,
    ...schemaHeadlineMaybe,
    ...schemaImageMaybe,
  };

  return {
    title,
    description,
    schema: pageSchemaForSEO,
    socialSharing: openGraph,
  };
};

/**
 * Fix round 2, fix 5: the tab title of a Console page is "Page name | CapeSwap". A title set in
 * Console often carries a tagline ("About CapeSwap | Buy and sell superhero collectibles", or
 * "CapeSwap | Buy and Sell Superhero Collectibles" on the home page). The tab keeps the page's
 * name and ends with the site's name; search engines' page name (schema) keeps the whole title.
 *
 * @param {string} title the title set in Console
 * @param {string?} marketplaceName
 * @returns {string}
 */
export const consoleTabTitle = (title, marketplaceName) => {
  const site = typeof marketplaceName === 'string' ? marketplaceName.trim() : '';
  const parts = `${title || ''}`
    .split(' | ')
    .map(part => part.trim())
    .filter(Boolean);
  const pageName = parts.find(part => part.toLowerCase() !== site.toLowerCase());
  if (!pageName) {
    return site || `${title || ''}`.trim();
  }
  return site ? `${pageName} | ${site}` : pageName;
};

/**
 * User friction #25: a Console page with no page title in its SEO settings had "CapeSwap" as its
 * tab title. It now takes its first section's heading: "Fees | CapeSwap". A title set in
 * Console still wins (as "Page name | CapeSwap", see consoleTabTitle).
 *
 * @param {Object} pageMetaProps from getMetadata
 * @param {Array<Object>} sections the page's sections
 * @param {string?} marketplaceName
 * @returns {Object} pageMetaProps with a title when the page has a heading
 */
export const withHeadingTitle = (pageMetaProps, sections, marketplaceName) => {
  if (pageMetaProps.title) {
    return { ...pageMetaProps, title: consoleTabTitle(pageMetaProps.title, marketplaceName) };
  }
  const heading = (sections || [])
    .map(section => section?.title?.content)
    .find(text => typeof text === 'string' && text.trim() !== '');
  if (!heading) {
    return pageMetaProps;
  }
  const title = marketplaceName ? `${heading.trim()} | ${marketplaceName}` : heading.trim();
  return { ...pageMetaProps, title, schema: { ...pageMetaProps.schema, name: title } };
};

const LoadingSpinner = () => {
  return (
    <div className={css.loading}>
      <IconSpinner delay={600} />
    </div>
  );
};

//////////////////
// Page Builder //
//////////////////

/**
 * @typedef {Object} FieldComponentConfig
 * @property {ReactNode} component
 * @property {Function} pickValidProps
 */

/**
 * PageBuilder can be used to build content pages using page-asset.json.
 *
 * Note: props can include a lot of things that depend on
 * - pageAssetsData: json asset that contains instructions how to build the page content
 *   - asset should contain an array of _sections_, which might contain _fields_ and an array of _blocks_
 *     - _blocks_ can also contain _fields_
 * - fallbackPage: component. If asset loading fails, this is used instead.
 * - options: extra mapping of 3 level of sub components
 *   - sectionComponents: { ['my-section-type']: { component: MySection } }
 *   - blockComponents: { ['my-component-type']: { component: MyBlock } }
 *   - fieldComponents: { ['my-field-type']: { component: MyField, pickValidProps: data => Number.isInteger(data.content) ? { content: data.content } : {} }
 *     - fields have this pickValidProps as an extra requirement for data validation.
 * - pageProps: props that are passed to src/components/Page/Page.js component
 *
 * @param {Object} props
 * @param {Object} props.pageAssetsData
 * @param {Array<Object>} props.pageAssetsData.sections
 * @param {Object} props.pageAssetsData.meta
 * @param {Object} props.pageAssetsData.meta.pageTitle
 * @param {Object} props.pageAssetsData.meta.pageDescription
 * @param {Object} props.pageAssetsData.meta.socialSharing
 * @param {boolean?} props.inProgress
 * @param {Object?} props.error
 * @param {ReactNode?} props.fallbackPage
 * @param {string} props.schemaType type from schema.org (e.g. 'Article', 'Website')
 * @param {string?} props.currentPage name of the current page based on route configuration
 * @param {Object} props.options
 * @param {Object<string,FieldComponentConfig>} props.options.fieldComponents custom field components
 * @returns {JSX.Element} page component
 */
const PageBuilder = props => {
  const {
    pageAssetsData,
    inProgress,
    error,
    fallbackPage,
    schemaType,
    options,
    currentPage,
    featuredListings,
    ...pageProps
  } = props;
  const config = useConfiguration();

  if (!pageAssetsData && fallbackPage && !inProgress && error) {
    return fallbackPage;
  }

  // Page asset contains UI info and metadata related to it.
  // - "sections" (data that goes inside <body>)
  // - "meta" (which is data that goes inside <head>)
  const { sections = [], meta = {} } = pageAssetsData || {};
  const pageMetaProps = withHeadingTitle(
    getMetadata(meta, schemaType, options?.fieldComponents),
    sections,
    config?.marketplaceName
  );

  // HeroDrop: "shop-menu" is the white menu row and the guarantee strip.
  // It has its own area, so only the dark header row above it stays at the top of the window.
  const layoutAreas = `
    topbar
    shop-menu
    main
    footer
  `;
  return (
    <StaticPage {...pageMetaProps} {...pageProps}>
      <LayoutComposer areas={layoutAreas} className={css.layout}>
        {props => {
          const { Topbar, ShopMenu, Main, Footer } = props;
          return (
            <>
              <Topbar as="header" className={css.topbar}>
                <TopbarContainer currentPage={currentPage} />
              </Topbar>
              <ShopMenu>
                <ShopMenuBar />
              </ShopMenu>
              <Main as="main" id="main-content" className={css.main}>
                {sections.length === 0 && inProgress ? (
                  <LoadingSpinner />
                ) : (
                  <SectionBuilder sections={sections} options={{ ...options, featuredListings }} />
                )}
              </Main>
              <Footer>
                <FooterContainer />
              </Footer>
            </>
          );
        }}
      </LayoutComposer>
    </StaticPage>
  );
};

export { LayoutComposer, StaticPage, SectionBuilder };

export default PageBuilder;
