import type { RequestHandler } from "express";
import bcrypt from "bcryptjs";

import type {
  CredentialType,
  ForgotPasswordType,
  ResetPasswordType,
  VerifyEmailType,
} from "#schemas";
import { EmailVerification, PasswordReset, RefreshToken, User } from "#models";
import { AuthError, HttpError } from "#errors";
import {
  REFRESH_COOKIE_NAME,
  clearRefreshCookie,
  createToken,
  hashToken,
  issueRefreshToken,
  sendAccountExistsEmail,
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "#auth";

const REGISTER_RESPONSE = {
  message:
    "We have sent an email to this address. Please check your inbox (and spam folder). If you already have an account, please log in.",
};

const FORGOT_PASSWORD_RESPONSE = {
  message:
    "If an account exists for this address, we have sent an email with a link to reset the password.",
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

  if (!record.email || !record.passwordHash || (await User.exists({ email: record.email }))) {
    throw new HttpError(400, "The link is invalid or has expired.");
  }

  const user = await User.create({
    email: record.email,
    passwordHash: record.passwordHash,
    emailVerified: true,
  });

  const { accessToken } = await createToken(user);
  await issueRefreshToken(res, user._id);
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

  if (existing) await User.deleteOne({ _id: existing._id });

  const passwordHash = await bcrypt.hash(password, 12);
  await sendVerificationEmail(email, passwordHash);
  res.status(200).json(REGISTER_RESPONSE);
};

// ---------login---------

export const login: RequestHandler<unknown, {}, CredentialType> = async (
  req,
  res,
) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });

  const passwordOk = user
    ? await bcrypt.compare(password, user.passwordHash)
    : false;

  if (!user || !passwordOk) {
    throw new AuthError(401, "Invalid email or password.");
  }

  if (!user.emailVerified) {
    throw new AuthError(403, "Please verify your email address first.");
  }

  const { accessToken } = await createToken(user);
  await issueRefreshToken(res, user._id);
  res.json({ accessToken });
};

// ---------refresh---------

export const refresh: RequestHandler = async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];

  if (typeof token !== "string") {
    throw new AuthError(401, "Not logged in.");
  }

  const record = await RefreshToken.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  const user = record ? await User.findById(record.userId) : null;

  if (!user) {
    clearRefreshCookie(res);
    throw new AuthError(401, "Session expired. Please log in again.");
  }

  const { accessToken } = await createToken(user);
  res.json({ accessToken });
};

// ---------logout---------

export const logout: RequestHandler = async (req, res) => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];

  if (typeof token === "string") {
    await RefreshToken.deleteOne({ tokenHash: hashToken(token) });
  }

  clearRefreshCookie(res);
  res.status(204).end();
};

// ---------me---------

export const me: RequestHandler = async (req, res) => {
  if (!req.user) { 
        throw new AuthError(401, "Authentication required.");
    }

    const user = await User.findById(req.user.id).select("email role")

  if (!user) {
    throw new AuthError(401, "Not logged in.");
  }

  res.json({ id: user._id.toHexString(), email: user.email, role: user.role });
};

// ---------forgotPassword---------

export const forgotPassword: RequestHandler<unknown, {}, ForgotPasswordType> = async (
  req,
  res,
) => {
  const user = await User.findOne({ email: req.body.email });

  if (user?.emailVerified) {
    await sendPasswordResetEmail(user);
  }

  res.status(200).json(FORGOT_PASSWORD_RESPONSE);
};

// ---------requestPasswordReset---------

export const requestPasswordReset: RequestHandler = async (req, res) => {
  if (!req.user) {
    throw new AuthError(401, "Authentication required.");
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    throw new AuthError(401, "Not logged in.");
  }

  await sendPasswordResetEmail(user);
  res.status(200).json(FORGOT_PASSWORD_RESPONSE);
};

// ---------resetPassword---------

export const resetPassword: RequestHandler<unknown, {}, ResetPasswordType> = async (
  req,
  res,
) => {
  
  const record = await PasswordReset.findOneAndDelete({
    tokenHash: hashToken(req.body.token),
    expiresAt: { $gt: new Date() },
  });

  const user = record ? await User.findById(record.userId) : null;
  if (!user) {
    throw new HttpError(400, "The link is invalid or has expired.");
  }

  user.passwordHash = await bcrypt.hash(req.body.password, 12);
  await user.save();

  await RefreshToken.deleteMany({ userId: user._id });
  await PasswordReset.deleteMany({ userId: user._id });

  res.json({ message: "Password changed. Please log in." });
};
