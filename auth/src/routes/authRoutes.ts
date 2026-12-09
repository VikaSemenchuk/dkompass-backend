import { Router } from 'express';
import { authLimiter, emailLimiter, requireAccessToken, validateBody } from '#middleware';
import { credentialSchema, verifyEmailSchema } from '#schemas';
import { login, logout, me, refresh, register, verifyEmail } from '#controllers';

export const authRoutes = Router()

authRoutes.post("/register", emailLimiter, validateBody(credentialSchema), register)
authRoutes.post("/verify-email", authLimiter, validateBody(verifyEmailSchema), verifyEmail);
authRoutes.post("/login", authLimiter, validateBody(credentialSchema), login);
authRoutes.post("/refresh", refresh);
authRoutes.post("/logout", logout);
authRoutes.get("/me", requireAccessToken, me);