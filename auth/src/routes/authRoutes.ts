import { Router } from 'express';
import {
  authLimiter,
  emailLimiter,
  passwordResetLimiter,
  requireAccessToken,
  validateBody,
} from '#middleware';
import {
  credentialSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '#schemas';
import {
  deleteAccount,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
  register,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
  verifyPassword,
} from '#controllers';

export const authRoutes = Router()

authRoutes.post("/register", emailLimiter, validateBody(credentialSchema), register)
authRoutes.post("/verify-email", authLimiter, validateBody(verifyEmailSchema), verifyEmail);
authRoutes.post("/forgot-password", passwordResetLimiter, validateBody(forgotPasswordSchema), forgotPassword);
authRoutes.post("/request-password-reset", passwordResetLimiter, requireAccessToken, requestPasswordReset);
authRoutes.post("/reset-password", authLimiter, validateBody(resetPasswordSchema), resetPassword);
authRoutes.post("/verify-password", authLimiter, requireAccessToken, validateBody(deleteAccountSchema), verifyPassword);
authRoutes.delete("/account", authLimiter, requireAccessToken, validateBody(deleteAccountSchema), deleteAccount);
authRoutes.post("/login", authLimiter, validateBody(credentialSchema), login);
authRoutes.post("/refresh", refresh);
authRoutes.post("/logout", logout);
authRoutes.get("/me", requireAccessToken, me);