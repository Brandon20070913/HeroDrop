/**
 * Trust rebuild 3-2: a buyer reviewing a seller picks one of two answers; a comment is optional.
 */
import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import configCapeSwapTrust from '../../../config/configCapeSwapTrust';

import ReviewForm from './ReviewForm';

const { screen, userEvent, waitFor } = testingLibrary;

describe('Review form with the two answers', () => {
  it('needs an answer; the comment is optional', async () => {
    const user = userEvent.setup();
    const sent = [];
    render(<ReviewForm withAnswers onSubmit={values => sent.push(values)} />);

    expect(screen.queryByRole('img', { name: /star/i })).not.toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'ReviewForm.reviewSubmit' });
    expect(submit).toBeDisabled();

    await user.click(screen.getByRole('radio', { name: 'HeroDrop.reviewAnswer.worse' }));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ reviewAnswer: 'worse' });
  });

  it('sends the comment with the answer', async () => {
    const user = userEvent.setup();
    const sent = [];
    render(<ReviewForm withAnswers onSubmit={values => sent.push(values)} />);
    await user.click(screen.getByRole('radio', { name: 'HeroDrop.reviewAnswer.matched' }));
    await user.type(screen.getByLabelText('HeroDrop.reviewAnswer.commentLabel'), 'Packed well');
    await user.click(screen.getByRole('button', { name: 'ReviewForm.reviewSubmit' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({ reviewAnswer: 'matched', reviewComment: 'Packed well' });
  });

  it('a seller reviewing a buyer keeps the stars', () => {
    render(<ReviewForm onSubmit={() => {}} />);
    expect(
      screen.queryByRole('radio', { name: 'HeroDrop.reviewAnswer.matched' })
    ).not.toBeInTheDocument();
    expect(screen.getByText('ReviewForm.reviewRatingLabel')).toBeInTheDocument();
  });

  it('keeps the stars while the switch is off', () => {
    const before = configCapeSwapTrust.switches.reviewAnswers;
    configCapeSwapTrust.switches.reviewAnswers = false;
    try {
      render(<ReviewForm withAnswers onSubmit={() => {}} />);
      expect(
        screen.queryByRole('radio', { name: 'HeroDrop.reviewAnswer.matched' })
      ).not.toBeInTheDocument();
    } finally {
      configCapeSwapTrust.switches.reviewAnswers = before;
    }
  });
});
