import { z } from 'zod';
import { passwordSchema } from './auth';

export const acceptInvitationSchema = z.object({
  token: z.string().min(20, 'Invalid invitation token'),
  name: z.string().trim().min(2).max(120).optional(),
  password: passwordSchema.optional(),
});

export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
