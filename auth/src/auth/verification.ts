import { EmailVerification } from "#models";
import type { Types } from "mongoose";
import { randomBytes } from "node:crypto";
import { hashToken } from "./tokens.ts";
import { sendEmail } from "#utils";

const VERIFICATION_HOURS = 2;
const VERIFICATION_TTL_MS = VERIFICATION_HOURS * 60 * 60 * 1000;

export async function sendVerificationEmail(user: {
  _id: Types.ObjectId;
  email: string;
}) {
  await EmailVerification.deleteMany({ userId: user._id });

  const token = randomBytes(32).toString("hex");
  await EmailVerification.create({
    userId: user._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
  });

  const link = `${process.env.CLIENT_URL}/verify-email?token=${token}`;
  await sendEmail(
    user.email,
    "Bestätigen Sie Ihre E-Mail-Adresse – DKompass",
    `<p>Willkommen bei DKompass! Öffnen Sie den Link und klicken Sie auf „Bestätigen“, um die Registrierung abzuschließen:</p>
     <p><a href="${link}">Bestätigen</a></p>
     <p>Der Link ist ${VERIFICATION_HOURS} Stunden gültig. Wenn Sie sich nicht registriert haben, ignorieren Sie diese E-Mail.</p>`,
  );
}

export async function sendAccountExistsEmail(email: string) {
  await sendEmail(
    email,
    "Sie haben bereits ein Konto – DKompass",
    `<p>Jemand (möglicherweise Sie) hat versucht, sich mit dieser E-Mail-Adresse bei DKompass zu registrieren. Für diese Adresse existiert bereits ein Konto.</p>
     <p><a href="${process.env.CLIENT_URL}/login">Zur Anmeldung</a></p>
     <p>Wenn Sie das nicht waren, können Sie diese E-Mail ignorieren.</p>`,
  );
}
