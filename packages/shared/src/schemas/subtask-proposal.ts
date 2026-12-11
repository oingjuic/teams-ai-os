import { z } from 'zod';
import { TaskPrioritySchema } from './task.js';

export const SubtaskProposalSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1),
  priority: TaskPrioritySchema,
  estimatedHours: z.number().positive().max(1000),
  rationale: z.string().trim().min(1),
});

export type SubtaskProposal = z.infer<typeof SubtaskProposalSchema>;

export const PrdBreakdownOutputSchema = z.object({
  subtasks: z.array(SubtaskProposalSchema).min(1),
});

export type PrdBreakdownOutput = z.infer<typeof PrdBreakdownOutputSchema>;
