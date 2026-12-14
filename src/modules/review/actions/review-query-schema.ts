import { z } from 'zod';

const flag = z.literal('1').optional().catch(undefined);

/** Parameters of /review; an invalid one is ignored. */
export const reviewQuerySchema = z.object({
  card: z.uuid().optional().catch(undefined),
  reveal: flag,
  rated: flag,
});

export type ReviewQuery = z.infer<typeof reviewQuerySchema>;
