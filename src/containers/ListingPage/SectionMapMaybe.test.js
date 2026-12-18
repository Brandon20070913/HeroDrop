import React from 'react';
import '@testing-library/jest-dom';

import { types as sdkTypes } from '../../util/sdkLoader';
import { getDefaultConfiguration, renderWithProviders as render } from '../../util/testHelpers';
import SectionMapMaybe from './SectionMapMaybe';

const { LatLng, UUID } = sdkTypes;

// CapeSwap (A6 "Errors"): with no map token the item page shows no map section at all.
describe('SectionMapMaybe', () => {
  const config = getDefaultConfiguration();
  const props = {
    geolocation: new LatLng(40, -74),
    publicData: { location: { address: 'Main Street 1' } },
    listingId: new UUID('listing-1'),
  };

  it('shows the location section when the map provider has a token', () => {
    const { getByRole } = render(<SectionMapMaybe {...props} mapsConfig={config.maps} />);
    expect(getByRole('heading', { name: 'ListingPage.locationTitle' })).toBeInTheDocument();
  });

  it('leaves the section out when the Mapbox token is missing', () => {
    const mapsConfig = { ...config.maps, mapProvider: 'mapbox', mapboxAccessToken: '' };
    const { queryByRole, container } = render(
      <SectionMapMaybe {...props} mapsConfig={mapsConfig} />
    );
    expect(queryByRole('heading', { name: 'ListingPage.locationTitle' })).toBeNull();
    expect(container.querySelector('#listing-location')).toBeNull();
  });
});
