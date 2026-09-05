import { config } from "dotenv";

config({
  path: `.env.${process.env.NODE_ENV || 'production'}.local`,
  override: true  // Force override system environment variables
});

export const {
  NODE_ENV,
  ACCESS_TOKEN_SECRET,
  REFRESH_TOKEN_SECRET,
  SHORT_TOKEN_SECRET,
  OTP_TOKEN_SECRET,
  WEB_TOKEN_SECRET,
  BASE_URL,
  BASE_URL1,
  ACCESS_EXPIRES_IN,
  REFRESH_EXPIRES_IN,
  SHORT_EXPIRES_IN,
  OTP_EXPIRES_IN,
  WEB_EXPIRES_IN,
  HOST,
  USER,
  PASSWORD,
  DATABASE,
  STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET,
  RPASSWORD,
  REVIEWER_EMAIL,
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
  IDENTIFIER,
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASS,
  EMAIL_FROM,
  FIREBASE_CREDENTIALS,
} = process.env;

export const PORT = process.env.PORT || 3000;