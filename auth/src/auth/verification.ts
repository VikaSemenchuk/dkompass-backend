import { EmailVerification } from "#models";
import type { Types } from "mongoose";
import { randomBytes } from "node:crypto";
import { hashToken } from "./tokens.ts";
import { renderEmail, sendEmail } from "#utils";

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
    renderEmail({
      title: "E-Mail-Adresse bestätigen",
      paragraphs: [
        "Willkommen bei DKompass! Klicken Sie auf die Schaltfläche, um Ihre E-Mail-Adresse zu bestätigen und die Registrierung abzuschließen.",
      ],
      button: { label: "Bestätigen", url: link },
      footer: `Der Link ist ${VERIFICATION_HOURS} Stunden gültig. Wenn Sie sich nicht registriert haben, ignorieren Sie diese E-Mail.`,
    }),
  );
}

export async function sendAccountExistsEmail(email: string) {
  await sendEmail(
    email,
    "Sie haben bereits ein Konto – DKompass",
    renderEmail({
      title: "Sie haben bereits ein Konto",
      paragraphs: [
        "Jemand (möglicherweise Sie) hat versucht, sich mit dieser E-Mail-Adresse bei DKompass zu registrieren. Für diese Adresse existiert bereits ein Konto.",
      ],
      button: { label: "Jetzt anmelden", url: `${process.env.CLIENT_URL}/login` },
      footer: "Wenn Sie das nicht waren, können Sie diese E-Mail ignorieren.",
    }),
  );
}
