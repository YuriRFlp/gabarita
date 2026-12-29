import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EXAM_STATUSES } from '../domain';
import { ExamStatusTag } from './ExamStatusTag';
import { STATUS_LABELS } from './format';

describe('SPEC-008 CA-20 — ExamStatusTag', () => {
  it.each(EXAM_STATUSES)('%s has a text and a decorative icon', (status) => {
    render(<ExamStatusTag status={status} />);
    const tag = screen.getByText(STATUS_LABELS[status]);
    expect(tag.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });
});
