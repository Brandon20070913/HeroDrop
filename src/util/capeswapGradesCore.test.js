const {
  GRADES,
  gradeIndexOf,
  availableGrades,
  cleanGradeScore,
  cleanCertNumber,
  gradedFactsOf,
  isProfessionallyGraded,
  gradeBandOfScore,
  gradeBandOf,
  needsFlawsNote,
} = require('./capeswapGradesCore');

describe('capeswapGradesCore', () => {
  it('has the five grades, best first', () => {
    expect(GRADES).toEqual(['new-sealed', 'like-new', 'very-good', 'good', 'fair']);
    expect(gradeIndexOf('new-sealed')).toBe(0);
    expect(gradeIndexOf('very-good')).toBe(2);
    expect(gradeIndexOf('fair')).toBe(4);
    expect(gradeIndexOf('graded')).toBe(-1);
    expect(gradeIndexOf(undefined)).toBe(-1);
  });

  it('offers only the grades Console has, in the grade order', () => {
    const before = {
      enumOptions: [
        { option: 'new-sealed' },
        { option: 'like-new' },
        { option: 'good' },
        { option: 'graded' },
      ],
    };
    expect(availableGrades(before)).toEqual(['new-sealed', 'like-new', 'good']);
    const after = {
      enumOptions: [
        { option: 'fair' },
        { option: 'good' },
        { option: 'very-good' },
        { option: 'like-new' },
        { option: 'new-sealed' },
      ],
    };
    expect(availableGrades(after)).toEqual(GRADES);
    expect(availableGrades(null)).toEqual([]);
  });

  it('accepts scores as graders write them and nothing else', () => {
    expect(cleanGradeScore('9.8')).toBe('9.8');
    expect(cleanGradeScore(' 10 ')).toBe('10');
    expect(cleanGradeScore('85')).toBe('85');
    expect(cleanGradeScore('u85')).toBe('U85');
    expect(cleanGradeScore('80+')).toBe('80+');
    expect(cleanGradeScore('0.5')).toBe('0.5');
    expect(cleanGradeScore('0')).toBe(null);
    expect(cleanGradeScore('101')).toBe(null);
    expect(cleanGradeScore('nine')).toBe(null);
    expect(cleanGradeScore('9.8 call me')).toBe(null);
    expect(cleanGradeScore('')).toBe(null);
    expect(cleanGradeScore(9.8)).toBe(null);
  });

  it('keeps certificate numbers short and trimmed', () => {
    expect(cleanCertNumber(' 1234567-001 ')).toBe('1234567-001');
    expect(cleanCertNumber('')).toBe(null);
    expect(cleanCertNumber('x'.repeat(31))).toBe(null);
  });

  it('reads the new graded fields', () => {
    const publicData = {
      condition: 'like-new',
      gradingCompany: 'cgc',
      gradeScore: '9.8',
      certNumber: '4001234001',
    };
    expect(gradedFactsOf(publicData)).toEqual({
      company: 'cgc',
      score: '9.8',
      oldGrade: null,
      certNumber: '4001234001',
    });
    expect(isProfessionallyGraded(publicData)).toBe(true);
    expect(gradeBandOf(publicData)).toBe('grade-9-5-to-9-9');
  });

  it('still counts older graded listings as graded', () => {
    expect(isProfessionallyGraded({ condition: 'graded', grade: 'grade-10' })).toBe(true);
    // The test listing "Xmen": New or sealed, with an old grade band and a cert number
    const xmen = { condition: 'new-sealed', grade: 'grade-10', certNumber: '123' };
    expect(gradedFactsOf(xmen)).toEqual({
      company: null,
      score: null,
      oldGrade: 'grade-10',
      certNumber: '123',
    });
    expect(gradeBandOf(xmen)).toBe('grade-10');
  });

  it('says not graded for everything else', () => {
    expect(gradedFactsOf({ condition: 'good' })).toBe(null);
    expect(gradedFactsOf({ condition: 'good', gradingCompany: 'made-up' })).toBe(null);
    expect(gradedFactsOf(null)).toBe(null);
    expect(isProfessionallyGraded({ condition: 'good', certNumber: '123' })).toBe(false);
  });

  it('puts scores in the old bands, and AFA scores in none', () => {
    expect(gradeBandOfScore('10')).toBe('grade-10');
    expect(gradeBandOfScore('9.9')).toBe('grade-9-5-to-9-9');
    expect(gradeBandOfScore('9.4')).toBe('grade-9-0-to-9-4');
    expect(gradeBandOfScore('8.5')).toBe('grade-8-0-to-8-9');
    expect(gradeBandOfScore('7')).toBe('grade-7-0-to-7-9');
    expect(gradeBandOfScore('6.5')).toBe('grade-6-9-and-below');
    expect(gradeBandOfScore('85')).toBe(null);
    expect(gradeBandOfScore('x')).toBe(null);
  });

  it('asks for a flaw description for any flaw', () => {
    expect(needsFlawsNote('minor')).toBe(true);
    expect(needsFlawsNote('noticeable')).toBe(true);
    expect(needsFlawsNote('none')).toBe(false);
    expect(needsFlawsNote(undefined)).toBe(false);
  });
});
