import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";

import type { CredentialType, VerifyEmailType } from "#schemas";
import { EmailVerification, User } from "#models";
import { HttpError } from "#errors";
import {
  createToken,
  hashToken,
  sendAccountExistsEmail,
  sendVerificationEmail,
} from "#auth";

const REGISTER_RESPONSE = {
  message:
    "We have sent an email to this address. Please check your inbox (and spam folder). If you already have an account, please log in.",
};

// -------verifyEmail-------

export const verifyEmail: RequestHandler<unknown, {}, VerifyEmailType> = async (
  req,
  res,
) => {
  const record = await EmailVerification.findOneAndDelete({
    tokenHash: hashToken(req.body.token),
    expiresAt: { $gt: new Date() },
  });

  if (!record) {
    throw new HttpError(400, "The link is invalid or has expired.");
  }

  const user = await User.findByIdAndUpdate(
    record.userId,
    { emailVerified: true },
    { returnDocument: "after" },
  );

  if (!user) {
    throw new HttpError(400, "The link is invalid or has expired.");
  }

  const { accessToken } = await createToken(user);
  res.json({ message: "Email address verified.", accessToken });
};

// ---------register---------

export const register: RequestHandler<unknown, {}, CredentialType> = async (
  req,
  res,
) => {
  const { email, password } = req.body;
  const existing = await User.findOne({ email });

  if (existing?.emailVerified) {
    await sendAccountExistsEmail(email);
    res.status(200).json(REGISTER_RESPONSE);
    return;
  }

  const user = existing ?? new User({ email });
  user.passwordHash = await bcrypt.hash(password, 12);
  await user.save();

  await sendVerificationEmail(user);
  res.status(200).json(REGISTER_RESPONSE);
};
