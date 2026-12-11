import { EmailVerification } from "#models";
import { randomBytes } from "node:crypto";
import { hashToken } from "./tokens.ts";
import { renderEmail, sendEmail } from "#utils";

const VERIFICATION_HOURS = 2;
const VERIFICATION_TTL_MS = VERIFICATION_HOURS * 60 * 60 * 1000;

// Saves a pending registration and sends the link. The account itself is
// created later, in verifyEmail. A new registration for the same address
// replaces the previous pending one (the last one wins).
export async function sendVerificationEmail(email: string, passwordHash: string) {
  await EmailVerification.deleteMany({ email });

  const token = randomBytes(32).toString("hex");
  await EmailVerification.create({
    email,
    passwordHash,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
  });

  const link = `${process.env.CLIENT_URL}/verify-email?token=${token}`;
  await sendEmail(
    email,
    "Bestätigen Sie Ihre E-Mail-Adresse – DKompass",
    renderEmail({
      title: "E-Mail-Adresse bestätigen",
      paragraphs: [
        "Willkommen bei DKompass! Klicken Sie auf die Schaltfläche, um Ihre E-Mail-Adresse zu bestätigen und die Registrierung abzuschließen.",
      ],
      button: { label: "Bestätigen", url: link },
      footer: `Der Link ist ${VERIFICATION_HOURS} Stunden gültig. Wenn Sie sich nicht registriert haben, ignorieren Sie diese E-Mail – es wird dann kein Konto erstellt.`,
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
