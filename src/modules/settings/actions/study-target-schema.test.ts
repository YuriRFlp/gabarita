import { describe, expect, it } from 'vitest';
import { readStudyTargetForm, studyTargetSchema } from './study-target-schema';

function form(entries: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(entries)) formData.set(name, value);
  return formData;
}

describe('CA-10 — study target form schema', () => {
  it('reads "Nenhum" without the box as no target and no notice', () => {
    const parsed = readStudyTargetForm(form({ targetExamId: '' }));

    expect(parsed.data).toEqual({
      targetExamId: null,
      targetNoticePublished: false,
      targetExamDate: null,
    });
  });

  it('reads "Nenhum" with the box checked as a null target and a true flag (the domain rejects it)', () => {
    const parsed = readStudyTargetForm(form({ targetExamId: '', targetNoticePublished: 'on' }));

    expect(parsed.data).toEqual({
      targetExamId: null,
      targetNoticePublished: true,
      targetExamDate: null,
    });
  });

  it('reads trt2 with the box checked', () => {
    const parsed = readStudyTargetForm(form({ targetExamId: 'trt2', targetNoticePublished: 'on' }));

    expect(parsed.data).toEqual({
      targetExamId: 'trt2',
      targetNoticePublished: true,
      targetExamDate: null,
    });
  });

  it('reads trt2 without the box as not published', () => {
    const parsed = readStudyTargetForm(form({ targetExamId: 'trt2' }));

    expect(parsed.data).toEqual({
      targetExamId: 'trt2',
      targetNoticePublished: false,
      targetExamDate: null,
    });
  });

  it.each(['TRT2', 'trt-2', 'a'.repeat(65), ' trt2'])(
    'rejects the exam id "%s"',
    (targetExamId) => {
      expect(readStudyTargetForm(form({ targetExamId })).success).toBe(false);
    },
  );

  it.each(['true', '1', 'off', ''])('rejects the box value "%s"', (value) => {
    expect(
      studyTargetSchema.safeParse({ targetExamId: 'trt2', targetNoticePublished: value }).success,
    ).toBe(false);
  });

  it('SPEC-019: reads the date as given and an empty or missing (disabled) date as none', () => {
    expect(
      readStudyTargetForm(form({ targetExamId: 'trt2', targetExamDate: '2027-03-10' })).data,
    ).toMatchObject({ targetExamDate: '2027-03-10' });
    expect(
      readStudyTargetForm(form({ targetExamId: 'trt2', targetExamDate: '' })).data,
    ).toMatchObject({ targetExamDate: null });
    expect(readStudyTargetForm(form({ targetExamId: '' })).data).toMatchObject({
      targetExamDate: null,
    });
  });

  it.each(['10/03/2027', '2027-3-10', '2027-03-10T00:00', ' 2027-03-10'])(
    'SPEC-019: rejects the date "%s" (the real calendar check is in the domain)',
    (targetExamDate) => {
      expect(readStudyTargetForm(form({ targetExamId: 'trt2', targetExamDate })).success).toBe(
        false,
      );
    },
  );

  it('rejects a missing targetExamId field', () => {
    expect(readStudyTargetForm(form({})).success).toBe(false);
  });
});
