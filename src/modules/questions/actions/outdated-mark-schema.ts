import { z } from 'zod';
import { MAX_OUTDATED_REASON_LENGTH, MAX_OUTDATED_REPLACED_BY_LENGTH } from '../domain';

/** Shape of the paper detail form; reason and replacedBy are required for "mark" by validateOutdatedMark (CA-68). */
export const outdatedMarkFormSchema = z.object({
  questionId: z.uuid(),
  intent: z.enum(['mark', 'unmark']),
  reason: z.string().trim().max(MAX_OUTDATED_REASON_LENGTH).optional(),
  replacedBy: z.string().trim().max(MAX_OUTDATED_REPLACED_BY_LENGTH).optional(),
});
export type OutdatedMarkForm = z.infer<typeof outdatedMarkFormSchema>;
