import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { fakeIntl, createUser } from '../../util/testData';

import UserDisplayName from './UserDisplayName';

const { screen } = testingLibrary;

// User friction #16: the Translate page promises usernames don't change
describe('UserDisplayName', () => {
  it("asks the browser's translator to leave the name as it is", () => {
    const user = createUser('u1');
    render(<UserDisplayName user={user} intl={fakeIntl} />);
    expect(screen.getByText(user.attributes.profile.displayName)).toHaveAttribute(
      'translate',
      'no'
    );
  });
});
