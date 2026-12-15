/**
 * Photo proof on the listing: what the seller sees for each answer. The site's server, the
 * Sharetribe SDK and the browser's photo drawing are faked.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import messages from '../../translations/en.json';
import PhotoProof, { STEP_LIMITS_MS } from './PhotoProof';

const { screen, fireEvent, act, waitFor } = testingLibrary;

// The Sharetribe SDK the upload goes through
const mockSdk = {
  images: { upload: jest.fn() },
  ownListings: { show: jest.fn(), update: jest.fn() },
};
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useDispatch: () => thunk => thunk(() => null, () => ({}), mockSdk),
}));

// The photo step itself is tested in capeswapPhotos.proof.test.js
const mockPrepare = jest.fn();
jest.mock('../../util/capeswapPhotos', () => ({
  ...jest.requireActual('../../util/capeswapPhotos'),
  prepareProofPhoto: (...args) => mockPrepare(...args),
}));

const LISTING = '00000000-0000-4000-8000-0000000000a1';
const listing = { id: { uuid: LISTING }, images: [] };
const PREPARED = {
  file: new window.File(['x'], 'photo-proof.jpg', { type: 'image/jpeg' }),
  check: { mediaType: 'image/jpeg', data: 'AAAA' },
};
const PICKED = new window.File(['y'], 'IMG_4821.HEIC', { type: 'image/heic' });
const EXPIRES = Date.parse('2026-12-17T02:00:00Z');

// The site's server: a function per path, answering the body sent
let server;
const json = body => ({ status: 200, json: async () => body });
beforeEach(() => {
  server = {
    '/api/ai/photo-proof/start': () => ({ ok: true, code: 'ACD34', expiresAt: EXPIRES }),
    '/api/ai/photo-proof/check': () => ({
      ok: true,
      outcome: 'passed',
      why: null,
      code: 'ACD34',
      result: 'signed',
    }),
    '/api/ai/photo-proof/confirm': () => ({ ok: true, state: 'added', date: '2026-12-15' }),
  };
  window.fetch = jest.fn(async (url, options) => {
    const path = Object.keys(server).find(p => url.endsWith(p));
    const answer = server[path](JSON.parse(options.body));
    return answer && typeof answer.then === 'function' ? answer : json(answer);
  });
  mockPrepare.mockReset().mockResolvedValue(PREPARED);
  mockSdk.images.upload
    .mockReset()
    .mockResolvedValue({ data: { data: { id: { uuid: 'img-9' } } } });
  mockSdk.ownListings.show.mockReset().mockResolvedValue({
    data: { data: { relationships: { images: { data: [{ id: { uuid: 'img-1' } }] } } } },
  });
  mockSdk.ownListings.update.mockReset().mockResolvedValue({});
});
afterEach(() => {
  delete window.fetch;
  jest.useRealTimers();
});

const getCode = async () => {
  render(<PhotoProof listing={listing} onDone={() => {}} />, { messages });
  fireEvent.click(screen.getByRole('button', { name: 'Add photo proof' }));
  await screen.findByText('ACD34', { selector: 'span' });
};
const sendPhoto = () => {
  fireEvent.change(screen.getByLabelText('Your photo with the code'), {
    target: { files: [PICKED] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check my photo' }));
};
const checkButton = () => screen.getByRole('button', { name: /Check my photo|Try again/ });

describe('Photo proof on the listing', () => {
  it('shows the code, the three steps and an example picture', async () => {
    await getCode();
    expect(screen.getByText('Write this code on paper.')).toBeInTheDocument();
    expect(screen.getByText('Put the paper next to the item.')).toBeInTheDocument();
    expect(screen.getByText('Take the photo.')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Example: the item with the code written on paper next to it',
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/^Works until Dec 1[67]/)).toBeInTheDocument();
  });

  it('passes: shows it is working, adds the photo to the listing, then the label', async () => {
    let finishCheck;
    server['/api/ai/photo-proof/check'] = () =>
      new Promise(resolve => {
        finishCheck = () =>
          resolve(json({ ok: true, outcome: 'passed', code: 'ACD34', result: 'signed' }));
      });
    await getCode();
    sendPhoto();
    expect(await screen.findAllByText('Checking your photo…')).not.toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('Checking your photo…');
    // The button says it is working and can't be pressed twice
    expect(screen.getByRole('button', { name: 'Checking your photo…' })).toBeDisabled();
    await act(async () => finishCheck());
    expect(await screen.findByText(/Photo proof added · Dec 15/)).toBeInTheDocument();
    // The cleaned photo went up, after the listing's current photos
    expect(mockSdk.images.upload).toHaveBeenCalledWith({ image: PREPARED.file });
    expect(mockSdk.ownListings.update).toHaveBeenCalledWith({
      id: listing.id,
      images: [{ uuid: 'img-1' }, { uuid: 'img-9' }],
    });
    const confirmBody = JSON.parse(window.fetch.mock.calls[2][1].body);
    expect(confirmBody).toEqual({ result: 'signed', imageId: 'img-9' });
  });

  it('no code: "We couldn\'t read the code", and the seller can try again', async () => {
    server['/api/ai/photo-proof/check'] = () => ({
      ok: true,
      outcome: 'failed',
      why: 'unreadable',
      code: 'ACD34',
    });
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText("We couldn't read the code. Try a closer photo with more light.")
    ).toBeInTheDocument();
    expect(mockSdk.images.upload).not.toHaveBeenCalled();
    // The same code stays; a new photo can be picked and checked
    expect(screen.getByText('ACD34', { selector: 'span' })).toBeInTheDocument();
    expect(checkButton()).toBeDisabled();
    sendPhoto();
    await waitFor(() => expect(window.fetch).toHaveBeenCalledTimes(3));
  });

  it('wrong code: "That code doesn\'t match. Your code is ACD34."', async () => {
    server['/api/ai/photo-proof/check'] = () => ({
      ok: true,
      outcome: 'failed',
      why: 'mismatch',
      code: 'ACD34',
    });
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText("That code doesn't match. Your code is ACD34.")
    ).toBeInTheDocument();
    expect(mockSdk.images.upload).not.toHaveBeenCalled();
  });

  it('item not in view: its own message', async () => {
    server['/api/ai/photo-proof/check'] = () => ({ ok: true, outcome: 'failed', why: 'item' });
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText(
        "We couldn't see the item clearly. Take the photo with the item and the paper both in view."
      )
    ).toBeInTheDocument();
  });

  it('too many tries a minute: "The check is busy"', async () => {
    server['/api/ai/photo-proof/check'] = () => ({ ok: false, error: 'limit-minute' });
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText('The check is busy. Try again in a minute.')
    ).toBeInTheDocument();
  });

  it('a photo kind this browser cannot open: says so, and sends nothing', async () => {
    mockPrepare.mockRejectedValue(Object.assign(new Error('photo-type'), { code: 'photo-type' }));
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText(
        "We can't open this kind of photo here. Try a JPG or PNG photo, or take a new one."
      )
    ).toBeInTheDocument();
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });

  it('a code that ran out: a new one at once, with a note', async () => {
    server['/api/ai/photo-proof/check'] = () => ({ ok: false, error: 'expired' });
    await getCode();
    server['/api/ai/photo-proof/start'] = () => ({ ok: true, code: 'WXY79', expiresAt: EXPIRES });
    sendPhoto();
    expect(await screen.findByText('WXY79', { selector: 'span' })).toBeInTheDocument();
    expect(
      screen.getByText('Your code ran out, so here is a new one. Write this one on the paper.')
    ).toBeInTheDocument();
  });

  it('never stays stuck: a check with no answer stops with a message', async () => {
    server['/api/ai/photo-proof/check'] = () => new Promise(() => {});
    await getCode();
    jest.useFakeTimers();
    sendPhoto();
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(STEP_LIMITS_MS.check + 1000);
    });
    jest.useRealTimers();
    expect(
      await screen.findByText('That took too long. Check your connection and try again.')
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Your photo with the code')).not.toBeDisabled();
  });

  it('AI check down or not sure: the photo is added and the seller sees "Waiting for review"', async () => {
    server['/api/ai/photo-proof/check'] = () => ({
      ok: true,
      outcome: 'review',
      why: 'ai-error',
      code: 'ACD34',
      result: 'signed',
    });
    server['/api/ai/photo-proof/confirm'] = () => ({
      ok: true,
      state: 'review',
      date: '2026-12-15',
    });
    await getCode();
    sendPhoto();
    expect(await screen.findByText(/^Waiting for review\./)).toBeInTheDocument();
    expect(mockSdk.images.upload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Photo proof added/)).not.toBeInTheDocument();
  });

  it('shows "Waiting for review" for a photo saved earlier', () => {
    const waiting = {
      ...listing,
      attributes: { metadata: { photoProofPending: { imageId: 'img-9', date: '2026-12-15' } } },
    };
    render(<PhotoProof listing={waiting} onDone={() => {}} />, { messages });
    expect(screen.getByText(/^Waiting for review\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add photo proof' })).toBeEnabled();
  });

  it('says when the last photo was not approved, so the seller tries again', () => {
    const rejected = {
      ...listing,
      attributes: { metadata: { photoProofRejected: { at: '2026-12-15T05:00:00Z' } } },
    };
    render(<PhotoProof listing={rejected} onDone={() => {}} />, { messages });
    expect(
      screen.getByText(
        "Your last Photo proof photo wasn't approved. Try again with a new photo of the item and your code."
      )
    ).toBeInTheDocument();
  });

  it('an upload that fails says so; a failed last step repeats only that step', async () => {
    mockSdk.images.upload.mockRejectedValueOnce({ status: 500 });
    await getCode();
    sendPhoto();
    expect(
      await screen.findByText("Your photo didn't upload. Check your connection and try again.")
    ).toBeInTheDocument();

    let confirms = 0;
    server['/api/ai/photo-proof/confirm'] = () => {
      confirms += 1;
      return confirms === 1
        ? { ok: false, error: 'failed' }
        : { ok: true, state: 'added', date: '2026-12-15' };
    };
    sendPhoto();
    expect(
      await screen.findByText('Something went wrong on our side. Try again in a minute.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/Photo proof added/)).toBeInTheDocument();
    // One photo uploaded for the two tries of the last step
    expect(mockSdk.images.upload).toHaveBeenCalledTimes(2);
    expect(confirms).toBe(2);
  });
});
