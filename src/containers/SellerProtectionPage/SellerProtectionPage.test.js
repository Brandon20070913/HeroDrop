/**
 * Launch basics, Build 4: the Seller Protection page, "Lost or broken in shipping" on the
 * Shipping rules page, and the links to Seller Protection. Off = none of it.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { fakeIntl } from '../../util/testData';
import {
  getHostedConfiguration,
  renderWithProviders as render,
  testingLibrary,
} from '../../util/testHelpers';
import en from '../../translations/en.json';
import wording from '../../config/configSellerProtectionWording';
import { CMSPageComponent } from '../CMSPage/CMSPage';
import SectionFooter from '../PageBuilder/SectionBuilder/SectionFooter/SectionFooter';
import SellerHelpPage from '../SellerHelpPage/SellerHelpPage';
import EditListingPricingAndStockForm from '../EditListingPage/EditListingWizard/EditListingPricingAndStockPanel/EditListingPricingAndStockForm';

import SellerProtectionPage from './SellerProtectionPage';

const { screen, waitFor } = testingLibrary;

const stateWith = on => ({ capeswapLaunchBasics: { switches: { sellerProtection: on } } });
const config = getHostedConfiguration();
const robots = () => document.head.querySelector('meta[name="robots"]');

const shippingData = {
  meta: {},
  sections: [
    {
      sectionId: 'policy',
      sectionType: 'article',
      title: { fieldType: 'heading1', content: 'Shipping rules' },
      description: { fieldType: 'paragraph', content: 'Last updated December 4, 2026' },
      blocks: [
        {
          blockId: 'text',
          blockType: 'defaultBlock',
          title: { fieldType: 'heading3', content: '' },
          text: {
            fieldType: 'markdown',
            content: '## For buyers\n\n- Customs.\n\n---\n\nQuestions? Ask us.\n',
          },
          callToAction: { fieldType: 'none' },
          alignment: 'left',
        },
      ],
    },
  ],
};

const renderCmsPage = (pageId, on) =>
  render(
    <CMSPageComponent
      params={{ pageId }}
      pageAssetsData={{ [pageId]: { data: shippingData } }}
      inProgress={false}
      featuredListingData={{}}
      getListingEntitiesById={() => []}
    />,
    { config, messages: en, initialState: stateWith(on) }
  );

describe('Launch basics, Build 4: the Seller Protection page', () => {
  afterEach(() => {
    document.head.querySelectorAll('meta[name="robots"]').forEach(m => m.remove());
  });

  it('is "not found" while the build is off', async () => {
    const staticContext = {};
    render(<SellerProtectionPage staticContext={staticContext} />, {
      config,
      messages: en,
      initialState: stateWith(false),
    });
    expect(staticContext.notfound).toBe(true);
    expect(screen.queryByRole('heading', { name: 'Seller Protection' })).toBeNull();
  });

  it('shows the final page, open to search engines, while on', async () => {
    render(<SellerProtectionPage staticContext={{}} />, {
      config,
      messages: en,
      initialState: stateWith(true),
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Seller Protection' })
    ).toBeInTheDocument();
    expect(screen.getByText('Last updated December 20, 2026')).toBeInTheDocument();
    expect(screen.queryByText(/\[PLACEHOLDER/)).toBeNull();
    expect(robots()).toBeNull();
  });

  it('hides the page from search engines while any text is a placeholder', async () => {
    const before = wording.page.updated;
    wording.page.updated = '[PLACEHOLDER: the date]';
    try {
      render(<SellerProtectionPage staticContext={{}} />, {
        config,
        messages: en,
        initialState: stateWith(true),
      });
      expect(await screen.findByText('[PLACEHOLDER: the date]')).toBeInTheDocument();
      await waitFor(() => expect(robots()).toHaveAttribute('content', 'noindex'));
    } finally {
      wording.page.updated = before;
    }
  });

  it('adds "Lost or broken in shipping" to the Shipping rules page only while on', async () => {
    renderCmsPage('shipping', true);
    expect(
      await screen.findByRole('heading', { name: 'Lost or broken in shipping' })
    ).toBeInTheDocument();
    expect(screen.getByText('Questions? Ask us.')).toBeInTheDocument();
    // The part's words are final, so search engines may list the Shipping rules page
    expect(screen.queryByText(/\[PLACEHOLDER/)).toBeNull();
    expect(robots()).toBeNull();
  });

  it('hides the Shipping rules page from search engines while the part is a placeholder', async () => {
    const before = wording.lostOrBroken.text;
    wording.lostOrBroken.text = '**[PLACEHOLDER]** Words to come.';
    try {
      renderCmsPage('shipping', true);
      expect(
        await screen.findByRole('heading', { name: 'Lost or broken in shipping' })
      ).toBeInTheDocument();
      await waitFor(() => expect(robots()).toHaveAttribute('content', 'noindex'));
    } finally {
      wording.lostOrBroken.text = before;
    }
  });

  it('leaves the Shipping rules page as it was while off', async () => {
    renderCmsPage('shipping', false);
    expect(await screen.findByRole('heading', { name: 'For buyers' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lost or broken in shipping' })).toBeNull();
    expect(robots()).toBeNull();
  });

  it('never adds the part to another page', async () => {
    renderCmsPage('fees', true);
    expect(await screen.findByRole('heading', { name: 'For buyers' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Lost or broken in shipping' })).toBeNull();
  });
});

describe('Launch basics, Build 4: links to Seller Protection', () => {
  const footer = on =>
    render(
      <SectionFooter
        sectionId="footer"
        sectionType="footer"
        socialMediaLinks={[]}
        blocks={[]}
        newsletterUrl=""
        socialUrls={{}}
      />,
      { messages: en, initialState: stateWith(on) }
    );

  it('links from the footer only while on', () => {
    const { unmount } = footer(true);
    expect(screen.getByRole('link', { name: 'Seller Protection' })).toHaveAttribute(
      'href',
      '/seller-protection'
    );
    unmount();
    footer(false);
    expect(screen.queryByRole('link', { name: /Seller Protection/ })).toBeNull();
  });

  it('links from Seller help only while on', () => {
    const { unmount } = render(<SellerHelpPage />, {
      messages: en,
      initialState: stateWith(true),
    });
    expect(screen.getByRole('link', { name: 'Seller Protection ›' })).toHaveAttribute(
      'href',
      '/seller-protection'
    );
    unmount();
    render(<SellerHelpPage />, { messages: en, initialState: stateWith(false) });
    expect(screen.queryByRole('link', { name: /Seller Protection/ })).toBeNull();
  });

  it('links from the sell form price step in a new tab only while on', () => {
    const form = on =>
      render(
        <EditListingPricingAndStockForm
          intl={fakeIntl}
          dispatch={() => null}
          onSubmit={v => v}
          marketplaceCurrency="USD"
          listingMinimumPriceSubUnits={0}
          unitType="item"
          listingType={{ listingType: 'sell-bikes', stockType: 'multipleItems' }}
          saveActionMsg="Save price"
          updated={false}
          updateInProgress={false}
          disabled={false}
          ready={false}
        />,
        { messages: en, initialState: stateWith(on) }
      );
    const { unmount } = form(true);
    const link = screen.getByRole('link', { name: 'Seller Protection. Opens in a new tab' });
    expect(link).toHaveAttribute('href', '/seller-protection');
    expect(link).toHaveAttribute('target', '_blank');
    unmount();
    form(false);
    expect(screen.queryByRole('link', { name: /Seller Protection/ })).toBeNull();
  });
});
