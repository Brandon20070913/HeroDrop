import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from './testHelpers';
import { IncludeScripts } from './includeScripts';

const { waitFor } = testingLibrary;

// Settings with Stripe on, so there is always one script to wait for
const settings = maps => ({
  marketplaceRootURL: 'http://localhost:3000',
  analytics: {},
  stripe: { publishableKey: 'pk_test_example' },
  maps,
});

const renderScripts = maps =>
  render(<IncludeScripts config={settings(maps)} initialPathname="/" />);

describe('IncludeScripts: the map scripts load only when they can work (fix #12)', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });

  it('adds the Mapbox scripts when Mapbox has a token', async () => {
    renderScripts({ mapProvider: 'mapbox', mapboxAccessToken: 'pk.example' });

    await waitFor(() => expect(document.head.querySelector('#mapbox_GL_JS')).toBeInTheDocument());
  });

  it('leaves the Mapbox scripts out without a token', async () => {
    renderScripts({ mapProvider: 'mapbox', mapboxAccessToken: '' });

    await waitFor(() => expect(document.head.querySelector('#stripe_js_v3')).toBeInTheDocument());
    expect(document.head.querySelector('#mapbox_GL_JS')).not.toBeInTheDocument();
    expect(document.head.querySelector('link[href*="mapbox-gl.css"]')).not.toBeInTheDocument();
  });

  it('leaves the Google Maps script out without a key', async () => {
    renderScripts({ mapProvider: 'googleMaps', googleMapsAPIKey: '' });

    await waitFor(() => expect(document.head.querySelector('#stripe_js_v3')).toBeInTheDocument());
    expect(document.head.querySelector('#GoogleMapsApi')).not.toBeInTheDocument();
  });
});
