import { Router } from 'express';
import { credentialSchema, verifyEmailSchema } from '#schemas';
import { register, verifyEmail } from '#controllers';
import { validateBody } from '#middleware';

export const authRoutes = Router()

authRoutes.post("/verify-email", validateBody(verifyEmailSchema), verifyEmail);
authRoutes.post("/register", validateBody(credentialSchema), register)