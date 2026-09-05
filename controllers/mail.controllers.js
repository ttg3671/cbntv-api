import nodemailer from "nodemailer";
import {
  SMTP_HOST,
  SMTP_PORT,
  SMTP_USER,
  SMTP_PASS,
  EMAIL_FROM
} from "../config/env.js";
import logger from "../libs/logger.js";

const transporter = nodemailer.createTransport({
  host: SMTP_HOST || "smtp.gmail.com",
  port: parseInt(SMTP_PORT) || 587,
  secure: parseInt(SMTP_PORT) === 465, // true for 465, false for other ports
  auth: {
    user: SMTP_USER,
    pass: SMTP_PASS,
  },
});

/**
 * Send an email
 * @param {Object} options - { to, subject, text, html }
 */
export const sendMail = async ({ to, subject, text, html }) => {
  try {
    const info = await transporter.sendMail({
      from: EMAIL_FROM || `"CultureBoxTV" <${SMTP_USER}>`,
      to,
      subject,
      text,
      html,
    });
    logger.info("Email sent: %s", info.messageId);
    return info;
  } catch (error) {
    logger.error("Error sending email", { error: error.message });
    throw error;
  }
};
