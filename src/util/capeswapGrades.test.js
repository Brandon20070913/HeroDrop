import { createIntl } from './reactIntl';
import messages from '../translations/en.json';
import { withFiveGradesFields } from './capeswapGradesCore';
import { conditionFromAnswers } from './capeswapCondition';
import { hasBoxToMap } from './capeswapFirstsFields';
import { BOX_MAP_RULES } from './capeswapTrustLevel';
import { showsRepairLink } from './capeswapRepair';
import {
  collectionConditionOptions,
  conditionOptionLabel,
  gradeBandLabel,
  gradeDefinition,
  gradeName,
  gradedLabelOf,
} from './capeswapGrades';

const intl = createIntl({ locale: 'en', messages });

// The Console fields before Part 21: three conditions and "Graded", and the old "Grade" field
const consoleBefore = [
  {
    key: 'condition',
    enumOptions: [
      { option: 'new-sealed', label: 'New or sealed' },
      { option: 'like-new', label: 'Like new' },
      { option: 'good', label: 'Good' },
      { option: 'graded', label: 'Graded' },
    ],
  },
  { key: 'grade', enumOptions: [{ option: 'grade-10', label: '10' }] },
  { key: 'universe', enumOptions: [{ option: 'marvel', label: 'Marvel' }] },
];

describe('the five grades on the site (trust rebuild 2-1)', () => {
  it('leaves out the old "Graded" condition and "Grade" field', () => {
    const fields = withFiveGradesFields(consoleBefore);
    expect(fields.map(f => f.key)).toEqual(['condition', 'universe']);
    expect(fields[0].enumOptions.map(o => o.option)).toEqual(['new-sealed', 'like-new', 'good']);
    // The fields handed in are not changed
    expect(consoleBefore[0].enumOptions).toHaveLength(4);
  });

  it('names each grade and says what it means', () => {
    expect(gradeName(intl, 'very-good')).toBe('Very Good');
    expect(gradeDefinition(intl, 'fair')).toBe('Damaged, repaired or incomplete.');
    expect(gradeName(intl, 'graded')).toBe(null);
  });

  it('shows a graded item as its company and score', () => {
    const fields = withFiveGradesFields(consoleBefore);
    const label = publicData => gradedLabelOf(publicData, intl, fields);
    expect(label({ condition: 'like-new', gradingCompany: 'cgc', gradeScore: '9.8' })).toBe(
      'CGC 9.8'
    );
    expect(label({ condition: 'good', gradingCompany: 'psa' })).toBe('PSA graded');
    expect(label({ condition: 'good', gradingCompany: 'other', gradeScore: '9' })).toBe('Graded 9');
    expect(label({ condition: 'good', gradingCompany: 'other' })).toBe('Graded');
    // Older listings: the old condition and score band
    expect(label({ condition: 'graded', grade: 'grade-9-5-to-9-9' })).toBe('Graded 9.5 to 9.9');
    expect(label({ condition: 'good' })).toBe(null);
  });

  it('keeps "Professionally graded" and the score bands in My collection', () => {
    const { conditions, grades } = collectionConditionOptions(
      withFiveGradesFields(consoleBefore),
      intl
    );
    expect(conditions.map(c => c.option)).toEqual(['new-sealed', 'like-new', 'good', 'graded']);
    expect(conditions[3].label).toBe('Professionally graded');
    expect(grades[0]).toEqual({ option: 'grade-10', label: '10' });
    expect(grades).toHaveLength(6);
    // While Console still has them, Console's own options are used
    expect(collectionConditionOptions(consoleBefore, intl).conditions).toBe(
      consoleBefore[0].enumOptions
    );
    expect(conditionOptionLabel([], 'graded', intl)).toBe('Professionally graded');
    expect(gradeBandLabel([], 'grade-6-9-and-below', intl)).toBe('6.9 and below');
  });

  it('suggests one of the five grades from the condition answers', () => {
    const five = ['new-sealed', 'like-new', 'very-good', 'good', 'fair'].map(option => ({
      option,
    }));
    const pick = answers => conditionFromAnswers(answers, null, five);
    expect(pick({ box: 'sealed' })).toBe('new-sealed');
    expect(pick({ box: 'opened', contents: 'complete', flaws: 'none' })).toBe('like-new');
    expect(pick({ box: 'opened', contents: 'complete', flaws: 'minor' })).toBe('very-good');
    expect(pick({ box: 'opened', contents: 'complete', flaws: 'noticeable' })).toBe('good');
    expect(pick({ box: 'no-box', contents: 'missing', flaws: 'none' })).toBe('fair');
    // Before Console has Very Good and Fair
    const three = withFiveGradesFields(consoleBefore)[0].enumOptions;
    expect(conditionFromAnswers({ contents: 'complete', flaws: 'minor' }, null, three)).toBe(
      'good'
    );
    expect(conditionFromAnswers({ contents: 'missing' }, null, three)).toBe('good');
  });

  it('has no box map and no repair link for a graded item', () => {
    expect(hasBoxToMap({ box: 'opened', condition: 'good' }, BOX_MAP_RULES)).toBe(true);
    expect(
      hasBoxToMap({ box: 'opened', condition: 'good', gradingCompany: 'afa' }, BOX_MAP_RULES)
    ).toBe(false);
    const listing = publicData => ({ attributes: { publicData }, images: [] });
    expect(showsRepairLink(listing({ condition: 'fair' }))).toBe(true);
    expect(showsRepairLink(listing({ condition: 'very-good' }))).toBe(true);
    expect(showsRepairLink(listing({ condition: 'fair', gradingCompany: 'cgc' }))).toBe(false);
  });
});
