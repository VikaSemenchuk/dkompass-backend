import { Router } from 'express';
import { authLimiter, emailLimiter, validateBody } from '#middleware';
import { credentialSchema, verifyEmailSchema } from '#schemas';
import { login, register, verifyEmail } from '#controllers';

export const authRoutes = Router()

authRoutes.post("/register", emailLimiter, validateBody(credentialSchema), register)
authRoutes.post("/verify-email", authLimiter, validateBody(verifyEmailSchema), verifyEmail);
authRoutes.post("/login", authLimiter, validateBody(credentialSchema), login);