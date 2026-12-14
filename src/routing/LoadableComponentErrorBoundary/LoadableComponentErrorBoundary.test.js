import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import * as log from '../../util/log';

import LoadableComponentErrorBoundary from './LoadableComponentErrorBoundary';

// The catcher is only used in a production build
jest.mock('../../config/settings', () => ({
  ...jest.requireActual('../../config/settings'),
  dev: false,
}));
jest.mock('../../util/log');

const { screen } = testingLibrary;

const Broken = () => {
  throw new Error('Something broke');
};

// User friction #8: a crash shows a page with a way on, not a blank page
describe('LoadableComponentErrorBoundary', () => {
  let consoleError;
  beforeEach(() => {
    // React writes the caught error to the console
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => consoleError.mockRestore());

  it('shows a page with Try again and a way home, and logs the crash', () => {
    render(
      <LoadableComponentErrorBoundary resetKey="/l/a">
        <Broken />
      </LoadableComponentErrorBoundary>
    );
    expect(screen.getByRole('alert')).toHaveTextContent('HeroDrop.pageError.heading');
    expect(screen.getByRole('button', { name: 'HeroDrop.pageError.tryAgain' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'HeroDrop.pageError.homeLink' })).toBeInTheDocument();
    expect(screen.queryByText('404')).toBeNull();
    expect(log.error).toHaveBeenCalledWith(expect.any(Error), 'page-crashed', expect.anything());
  });

  it('tries again when the visitor goes to another page', () => {
    const { rerender } = render(
      <LoadableComponentErrorBoundary resetKey="/l/a">
        <Broken />
      </LoadableComponentErrorBoundary>
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    rerender(
      <LoadableComponentErrorBoundary resetKey="/l/b">
        <p>Another page</p>
      </LoadableComponentErrorBoundary>
    );
    expect(screen.getByText('Another page')).toBeInTheDocument();
  });
});
