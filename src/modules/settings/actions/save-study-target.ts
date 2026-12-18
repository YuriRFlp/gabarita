'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/shared/supabase';
import {
  readActiveExamOptions,
  readStudyTarget,
  saveStudyTarget as writeStudyTarget,
} from '../data/settings-repository';
import { resolveExamDateOnSave, validateExamDate, validateStudyTarget } from '../domain';
import {
  EXAM_DATE_CLEARED_MESSAGE,
  NOTICE_REQUIRES_TARGET_MESSAGE,
  STUDY_TARGET_FAILURE_MESSAGE,
  STUDY_TARGET_SAVED_MESSAGE,
  examDateError,
  readStudyTargetForm,
  type StudyTargetFormState,
} from './study-target-schema';

// Duplicated from auth/domain: importing @/modules/auth would create an import cycle (as in set-theme).
const LOGIN_ROUTE = '/login';

const FAILURE: StudyTargetFormState = { status: 'error', message: STUDY_TARGET_FAILURE_MESSAGE };

/** The input of type date only sends 'YYYY-MM-DD' or ''; anything else on that field is typed by hand. */
function onlyTheDateIsMalformed(issues: ReadonlyArray<{ path: PropertyKey[] }>): boolean {
  return issues.every((issue) => issue.path[0] === 'targetExamDate');
}

export async function saveStudyTarget(
  _previous: StudyTargetFormState,
  formData: FormData,
): Promise<StudyTargetFormState> {
  const parsed = readStudyTargetForm(formData);
  if (!parsed.success) {
    return onlyTheDateIsMalformed(parsed.error.issues) ? examDateError('invalid_date') : FAILURE;
  }

  const client = await createSupabaseServerClient();
  const { data } = await client.auth.getUser();
  if (!data.user) redirect(LOGIN_ROUTE);

  const saved = await readStudyTarget(client, data.user.id);
  if (!saved.ok) return FAILURE;

  const target = validateStudyTarget(parsed.data);
  if (!target.ok) return { status: 'error', message: NOTICE_REQUIRES_TARGET_MESSAGE };

  const resolved = resolveExamDateOnSave({ saved: saved.value, submitted: target.value });
  // A date kept as saved is not checked again, so saving the notice after the exam still works.
  if (resolved.targetExamDate !== saved.value.targetExamDate) {
    const examDate = validateExamDate(
      { examDate: resolved.targetExamDate, targetExamId: target.value.targetExamId },
      new Date(),
    );
    if (!examDate.ok) return examDateError(examDate.error);
  }

  if (target.value.targetExamId !== null) {
    const options = await readActiveExamOptions(client);
    if (!options.ok) return FAILURE;
    if (!options.value.some((option) => option.id === target.value.targetExamId)) return FAILURE;
  }

  const written = await writeStudyTarget(client, data.user.id, {
    ...target.value,
    targetExamDate: resolved.targetExamDate,
  });
  if (!written.ok) return FAILURE;

  revalidatePath('/');
  revalidatePath('/settings');
  revalidatePath('/review');
  return {
    status: 'saved',
    message: resolved.clearedByTargetChange
      ? EXAM_DATE_CLEARED_MESSAGE
      : STUDY_TARGET_SAVED_MESSAGE,
  };
}
