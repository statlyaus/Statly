import { z } from 'zod';

import { aflTradeValueSummarySchema } from '@/types/aflTradeIntelligence';

import {
  statlyGradesForSummary,
  statlyGradesFromProbabilities,
  type AflTradeStatlyGradeInput,
  type AflTradeStatlyGradeResult,
} from './statlyGrade';

export {
  AFL_TRADE_STATLY_GRADE_POLICY,
  AFL_TRADE_STATLY_GRADES,
  type AflTradeStatlyClubGrade,
  type AflTradeStatlyGrade,
  type AflTradeStatlyGradeResult,
  type AflTradeStatlyGradeState,
} from './statlyGrade';

const probabilityGradeInputSchema = z
  .object({
    availability: z.enum(['available', 'available_partial', 'stale', 'failed_previous_available']),
    clubs: z
      .array(
        z
          .object({
            aflClubId: z.string().trim().min(1).max(200),
            clubName: z.string().trim().min(1).max(120),
            finishesAheadProbability: z.number().finite().min(0).max(1),
          })
          .strict()
      )
      .min(2)
      .max(18),
    confidenceLevel: z.enum(['low', 'moderate', 'high']),
    coverageRatio: z.number().finite().min(0).max(1),
    coverageStatus: z.enum(['complete', 'partial']),
    developmentPreview: z.boolean(),
    practicalEquivalenceProbability: z.number().finite().min(0).max(1),
    view: z.enum(['at_trade', 'realized', 'remaining', 'current']),
  })
  .strict()
  .superRefine((input, context) => {
    const clubIds = input.clubs.map(({ aflClubId }) => aflClubId);
    const competitiveProbability = input.clubs.reduce(
      (sum, club) => sum + club.finishesAheadProbability,
      0
    );
    if (new Set(clubIds).size !== clubIds.length) {
      context.addIssue({
        code: 'custom',
        path: ['clubs'],
        message: 'Grade inputs require unique AFL clubs.',
      });
    }
    if (Math.abs(competitiveProbability + input.practicalEquivalenceProbability - 1) > 1e-8) {
      context.addIssue({
        code: 'custom',
        path: ['clubs'],
        message: 'Finish-ahead and practical-equivalence probabilities must exhaust unit mass.',
      });
    }
    if (
      (input.coverageStatus === 'complete' && input.coverageRatio !== 1) ||
      (input.coverageStatus === 'partial' && input.coverageRatio >= 1)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['coverageRatio'],
        message: 'Complete coverage requires ratio 1; partial coverage requires a ratio below 1.',
      });
    }
  });

export function deriveAflTradeStatlyGradesFromProbabilities({
  clubs,
  ...input
}: AflTradeStatlyGradeInput): AflTradeStatlyGradeResult {
  return statlyGradesFromProbabilities(
    probabilityGradeInputSchema.parse({
      ...input,
      clubs: clubs.map(({ aflClubId, clubName, finishesAheadProbability }) => ({
        aflClubId,
        clubName,
        finishesAheadProbability,
      })),
    })
  );
}

export function deriveAflTradeStatlyGrades(input: unknown): AflTradeStatlyGradeResult {
  return statlyGradesForSummary(aflTradeValueSummarySchema.parse(input));
}
