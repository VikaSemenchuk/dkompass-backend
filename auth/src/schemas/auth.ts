import { z } from "zod";
export const credentialSchema = z.object({
  email: z.string("Email is required").trim().toLowerCase().pipe(z.email("Invalid email address")),
  password: z
    .string("Password is required")
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be at most 72 characters"),
});

export const verifyEmailSchema = z.object({
  token: z.string("Token is required").length(64, "Invalid token"),
});

export type CredentialType = z.infer<typeof credentialSchema>
export type VerifyEmailType = z.infer<typeof verifyEmailSchema>;
