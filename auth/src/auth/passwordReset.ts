import type { Types } from "mongoose";
import { randomBytes } from "node:crypto";
import { PasswordReset } from "#models";
import { getClientUrl, renderEmail, sendEmail } from "#utils";
import { hashToken } from "./tokens.ts";

const RESET_HOURS = 1;
const RESET_TTL_MS = RESET_HOURS * 60 * 60 * 1000;

export async function sendPasswordResetEmail(user: {
  _id: Types.ObjectId;
  email: string;
}) {
  await PasswordReset.deleteMany({ userId: user._id });

  const token = randomBytes(32).toString("hex");
  await PasswordReset.create({
    userId: user._id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  });

  const link = `${getClientUrl()}/reset-password?token=${token}`;
  await sendEmail(
    user.email,
    "Passwort zurücksetzen – DKompass",
    renderEmail({
      title: "Passwort zurücksetzen",
      paragraphs: [
        "Für Ihr DKompass-Konto wurde das Zurücksetzen des Passworts angefordert. Klicken Sie auf die Schaltfläche, um ein neues Passwort zu wählen.",
      ],
      button: { label: "Neues Passwort wählen", url: link },
      footer: `Der Link ist ${RESET_HOURS} Stunde gültig und kann nur einmal verwendet werden. Wenn Sie das nicht angefordert haben, ignorieren Sie diese E-Mail – Ihr Passwort bleibt unverändert.`,
    }),
  );
}
