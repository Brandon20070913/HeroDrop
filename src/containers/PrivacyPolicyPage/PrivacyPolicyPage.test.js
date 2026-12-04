import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';

import { PrivacyPolicyPageComponent } from './PrivacyPolicyPage';

const { waitFor } = testingLibrary;

describe('PrivacyPolicyPage', () => {
  it('renders the Fallback page on error', async () => {
    const errorMessage = 'PrivacyPolicyPage failed';
    let e = new Error(errorMessage);
    e.type = 'error';
    e.name = 'Test';

    const { getByText } = render(
      <PrivacyPolicyPageComponent pageAssetsData={null} inProgress={false} error={e} />
    );

    await waitFor(() => {
      expect(getByText('Privacy Policy')).toBeInTheDocument();
      expect(getByText('An error occurred')).toBeInTheDocument();
    });
  });

  // HeroDrop: the page lays out its text through one class on the page's outer element.
  // The wording itself comes from Console and is shown as written.
  it('shows the Console wording as written, inside its own page class', async () => {
    const data = {
      sections: [
        {
          sectionType: 'article',
          sectionId: 'privacy',
          title: { fieldType: 'heading1', content: 'Privacy Policy' },
          blocks: [
            {
              blockType: 'defaultBlock',
              blockId: 'text',
              text: {
                fieldType: 'markdown',
                content:
                  '# 1 - A section\n\n## 1.1 - A part\n\nSome wording from Console.\n\n- One item',
              },
            },
          ],
        },
      ],
      meta: {},
    };

    const { getByText, getByRole } = render(
      <PrivacyPolicyPageComponent
        pageAssetsData={{ privacyPolicy: { data } }}
        inProgress={false}
        error={null}
      />
    );

    await waitFor(() => {
      expect(getByText('Some wording from Console.')).toBeInTheDocument();
    });
    expect(getByRole('heading', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(getByRole('heading', { name: '1 - A section' })).toBeInTheDocument();
    expect(getByRole('heading', { name: '1.1 - A part' })).toBeInTheDocument();
    expect(getByText('One item')).toBeInTheDocument();

    expect(document.getElementById('page')).toHaveClass('privacyPage');
  });
});
