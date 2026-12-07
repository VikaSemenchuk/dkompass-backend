import { email, pipe, z } from "zod";
export const registerBodySchema = z.object({
    email: z.string("email_required").trim().toLowerCase().pipe(z.email()),
    password: z.string("password_required").min(8, "password_too_short").max(72, "password_too_long")
})