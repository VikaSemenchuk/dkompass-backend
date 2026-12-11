import { z } from "zod";

const emailField = z.string("Email is required").trim().toLowerCase().pipe(z.email("Invalid email address"));
const passwordField = z
  .string("Password is required")
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters");

export const credentialSchema = z.object({
  email: emailField,
  password: passwordField,
});

export const verifyEmailSchema = z.object({
  token: z.string("Token is required").length(64, "Invalid token"),
});

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export const resetPasswordSchema = z.object({
  token: z.string("Token is required").length(64, "Invalid token"),
  password: passwordField,
});

export const deleteAccountSchema = z.object({
  password: z.string("Password is required").min(1, "Password is required").max(72, "Invalid password"),
});

export type CredentialType = z.infer<typeof credentialSchema>
export type VerifyEmailType = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordType = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordType = z.infer<typeof resetPasswordSchema>;
export type DeleteAccountType = z.infer<typeof deleteAccountSchema>;
