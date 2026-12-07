import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import { types as sdkTypes } from '../../../../util/sdkLoader';
import { postJson } from '../../../../util/capeswapOneTap';

import PhotoDescriptions from './PhotoDescriptions';

jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, waitFor, fireEvent } = testingLibrary;
const { UUID } = sdkTypes;

const image = id => ({
  id: new UUID(id),
  type: 'image',
  attributes: {
    variants: {
      'listing-card': { name: 'listing-card', width: 400, height: 400, url: 'https://x/a.jpg' },
    },
  },
});

const listingWith = altTexts => ({
  id: new UUID('listing-1'),
  type: 'ownListing',
  attributes: { title: 'Stitch plush', publicData: { capeswapAltText: altTexts } },
  images: [image('img-1'), image('img-2')],
});

describe('Photo descriptions', () => {
  beforeEach(() => postJson.mockReset());

  it('asks the AI for the missing ones when the photos are saved, and shows what it wrote', async () => {
    postJson.mockResolvedValue({
      ok: true,
      written: 1,
      descriptions: { 'img-1': 'Stitch plush, front', 'img-2': 'Stitch plush, tag on the back' },
    });
    const onSaved = jest.fn();
    render(
      <PhotoDescriptions
        listing={listingWith({ 'img-1': 'Stitch plush, front' })}
        writeMissing
        onSaved={onSaved}
      />
    );
    expect(screen.getByText('HeroDrop.photoDescriptions.title')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByDisplayValue('Stitch plush, tag on the back')).toBeInTheDocument()
    );
    expect(postJson).toHaveBeenCalledTimes(1);
    expect(postJson.mock.calls[0]).toEqual(['/api/ai/alt-text', { listingId: 'listing-1' }]);
    expect(onSaved).toHaveBeenCalled();
    expect(screen.getByText('HeroDrop.photoDescriptions.written')).toBeInTheDocument();
  });

  it("saves the seller's changes, and never asks the AI when every photo has one", async () => {
    postJson.mockResolvedValue({
      ok: true,
      written: 0,
      descriptions: { 'img-1': 'Stitch plush with the tag', 'img-2': '' },
    });
    render(
      <PhotoDescriptions
        listing={listingWith({ 'img-1': 'Stitch plush', 'img-2': '' })}
        writeMissing
      />
    );
    expect(postJson).not.toHaveBeenCalled();
    const input = screen.getByDisplayValue('Stitch plush');
    expect(input).toHaveAttribute('maxLength', '125');
    fireEvent.change(input, { target: { value: 'Stitch plush with the tag' } });
    fireEvent.click(screen.getByText('HeroDrop.photoDescriptions.save'));
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.photoDescriptions.saved')).toBeInTheDocument()
    );
    expect(postJson.mock.calls[0][1]).toEqual({
      listingId: 'listing-1',
      descriptions: { 'img-1': 'Stitch plush with the tag', 'img-2': '' },
    });
  });

  it('lets the seller write them when the AI is resting', async () => {
    postJson.mockResolvedValue({ ok: false, error: 'off' });
    render(<PhotoDescriptions listing={listingWith({})} writeMissing />);
    await waitFor(() =>
      expect(screen.getByText('HeroDrop.photoDescriptions.writeYourself')).toBeInTheDocument()
    );
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });

  it('waits for the editor to ask, for a new listing', () => {
    render(<PhotoDescriptions listing={listingWith({})} writeMissing={false} />);
    expect(postJson).not.toHaveBeenCalled();
    expect(screen.getByText('HeroDrop.photoDescriptions.write')).toBeInTheDocument();
  });
});
