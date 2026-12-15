import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import messages from '../../translations/en.json';
import PhotoProofQueue from './PhotoProofQueue';

const { screen, userEvent } = testingLibrary;

const LISTING = '00000000-0000-4000-8000-0000000000e2';
const proof = {
  listing: {
    id: LISTING,
    title: 'LEGO Icons Toothless 10375',
    authorName: 'Brandon',
    photos: [{ id: 'img-1', url: 'https://x.test/1.jpg' }],
  },
  pending: {
    imageId: 'img-9',
    date: '2026-12-15',
    at: '2026-12-15T02:00:00.000Z',
    why: 'ai-error',
    reason: '',
  },
  codes: ['ACD34'],
  photo: { id: 'img-9', url: 'https://x.test/proof.jpg' },
};

describe('Photo proof waiting for review (admin page)', () => {
  it('shows the photo beside the listing photos, why it waits, and the code', () => {
    render(<PhotoProofQueue proofs={[proof]} onDecide={() => {}} />, { messages });
    expect(screen.getByText('Photo proof waiting for review')).toBeInTheDocument();
    expect(screen.getByText("The AI check didn't answer")).toBeInTheDocument();
    expect(screen.getByText('ACD34')).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: "The seller's Photo proof photo for LEGO Icons Toothless 10375",
      })
    ).toHaveAttribute('src', 'https://x.test/proof.jpg');
    expect(screen.getByText('By Brandon.')).toBeInTheDocument();
  });

  it('sends Approve and Reject photo for that listing', async () => {
    const user = userEvent.setup();
    const onDecide = jest.fn();
    render(<PhotoProofQueue proofs={[proof]} onDecide={onDecide} />, { messages });
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await user.click(screen.getByRole('button', { name: 'Reject photo' }));
    expect(onDecide.mock.calls).toEqual([['proof-approve', LISTING], ['proof-reject', LISTING]]);
  });

  it('says when nothing waits', () => {
    render(<PhotoProofQueue proofs={[]} onDecide={() => {}} />, { messages });
    expect(screen.getByText('No Photo proof photos are waiting.')).toBeInTheDocument();
  });
});
