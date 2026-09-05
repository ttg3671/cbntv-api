import { ReasonCode } from "../utils/reasonCode.js";
import dbConnectionPromise from "../config/db.js";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import {
  OTP_TOKEN_SECRET,
  OTP_EXPIRES_IN,
  STRIPE_SECRET_KEY
} from "../config/env.js";
import logger from "../libs/logger.js";
import Stripe from "stripe";
import { clearCache } from "../utils/cache.js";

import {
  handleValidationErrors,
  createError
} from "../utils/validationHelper.js";

import {
  asyncHandler,
  withTransaction
} from '../utils/paginationHelper.js';

import { generateTokens, setTokenCookie, verifyToken, generateSpecificToken, isReviewer } from '../utils/authHelper.js';
import admin from "./firebase.controllers.js";
import redisClient from "../config/redis.js";
import { sendMail } from "./mail.controllers.js";
import { token } from "morgan";

const stripeInstance = new Stripe(STRIPE_SECRET_KEY);

const generateNameFromEmail = (email) => {
  if (!email) return "User";
  
  // 1. Get part before @
  // 2. Replace dots, underscores, and dashes with spaces
  // 3. Capitalize the first letter of each word
  return email.split('@')[0]
    .replace(/[._-]/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

// Result: "john.doe@gmail.com" -> "John Doe"

function generateSecureOTP() {
  const otp = crypto.randomInt(100000, 1000000); // 6 digits
  return otp.toString();
}

/**
 * Send OTP for Email Verification/Login
 * Includes Redis-based rate limiting
 */
export const sendOTP = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { email } = req.body;

  const rateLimitKey = `otp_ratelimit:${email}`;
  const otpKey = `otp:${email}`;

  // 1. Rate Limiting Check (e.g., 1 minute between sends)
  const isRateLimited = await redisClient.get(rateLimitKey);
  if (isRateLimited) {
    throw createError("Please wait 5 minute before requesting another OTP", 429);
  }

  // 2. Generate and Store OTP
  const otp = generateSecureOTP();
  await redisClient.set(otpKey, otp, "EX", 600); // 10 minutes expiry
  await redisClient.set(rateLimitKey, "1", "EX", 60); // 1 minute rate limit

  // 3. Send Email
  try {
    await sendMail({
      to: email,
      subject: "Your CultureBoxTV OTP",
      text: `Your OTP for CultureBoxTV is: ${otp}. It expires in 10 minutes.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
          <h2 style="color: #333; text-align: center;">CultureBoxTV Verification</h2>
          <p>Hello,</p>
          <p>Your OTP for verification is:</p>
          <div style="background: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #d32f2f;">
            ${otp}
          </div>
          <p>This OTP will expire in 10 minutes. If you did not request this, please ignore this email.</p>
          <p>Best regards,<br/>The CultureBoxTV Team</p>
        </div>
      `,
    });
  } catch (error) {
    // Cleanup Redis if email fails so user can try again immediately
    await redisClient.del(rateLimitKey);
    await redisClient.del(otpKey);
    throw createError("Failed to send OTP email. Please try again later.", 500);
  }

  res.status(200).json({
    isSuccess: true,
    message: "OTP sent successfully to your email."
  });
});

/**
 * Forgot Password - Send OTP
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { email } = req.body;

  // 1. Verify user exists in Firebase
  try {
    await admin.auth().getUserByEmail(email);
  } catch (error) {
    // We don't want to leak if a user exists or not, but usually for forgot password, 
    // it's okay to say "If your email is registered, you will receive an OTP"
    // Or just throw if we want to be explicit.
    throw createError("User not found with this email", 404);
  }

  const rateLimitKey = `forgot_ratelimit:${email}`;
  const otpKey = `forgot_otp:${email}`;

  // 2. Rate Limiting (2 minutes)
  const isRateLimited = await redisClient.get(rateLimitKey);
  if (isRateLimited) {
    throw createError("Please wait 5 minutes before requesting another reset OTP", 429);
  }

  // 3. Generate and Store OTP
  const otp = generateSecureOTP();
  await redisClient.set(otpKey, otp, "EX", 600); // 10 minutes
  await redisClient.set(rateLimitKey, "1", "EX", 120); // 2 minutes

  // 4. Send Email
  await sendMail({
    to: email,
    subject: "Reset Your CultureBoxTV Password",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee;">
        <h2 style="color: #333; text-align: center;">Password Reset Request</h2>
        <p>Hello,</p>
        <p>You requested to reset your password. Use the OTP below to proceed:</p>
        <div style="background: #f4f4f4; padding: 20px; text-align: center; font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #d32f2f;">
          ${otp}
        </div>
        <p>This OTP will expire in 10 minutes. If you did not request this, please secure your account.</p>
        <p>Best regards,<br/>The CultureBoxTV Team</p>
      </div>
    `,
  });

  res.status(200).json({
    isSuccess: true,
    message: "Password reset OTP sent to your email."
  });
});

/**
 * Verify Reset OTP - Returns a Reset Token if valid
 */
export const verifyResetOTP = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { email, otp } = req.body;

  const otpKey = `forgot_otp:${email}`;

  // 1. Verify OTP
  const storedOtp = await redisClient.get(otpKey);
  if (!storedOtp || storedOtp !== otp) {
    throw createError("Invalid or expired OTP", 400);
  }

  // 2. Cleanup OTP (One-time use)
  await redisClient.del(otpKey);

  // 3. Generate Reset Token (Short-lived: 5 mins)
  const resetToken = generateSpecificToken(
    { email }, 
    OTP_TOKEN_SECRET, 
    OTP_EXPIRES_IN || '5m'
  );

  res.status(200).json({
    isSuccess: true,
    message: "OTP verified. Use the resetToken to update your password.",
    data: { resetToken }
  });
});

/**
 * Reset Password - Verify resetToken and Update Password in Firebase
 */
export const resetPassword = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { resetToken, newPassword } = req.body;

  // 1. Verify Reset Token
  let decoded;
  try {
    decoded = await verifyToken(resetToken, OTP_TOKEN_SECRET);
  } catch (error) {
    throw createError("Reset link is invalid or has expired", 401);
  }

  const { email } = decoded;

  // 2. Update Password in Firebase
  try {
    const userRecord = await admin.auth().getUserByEmail(email);
    await admin.auth().updateUser(userRecord.uid, {
      password: newPassword
    });
    
    // Cleanup rate limit
    await redisClient.del(`forgot_ratelimit:${email}`);

    res.status(200).json({
      isSuccess: true,
      message: "Password updated successfully. You can now login with your new password."
    });
  } catch (error) {
    logger.error("Firebase password update failed", { error: error.message });
    throw createError("Failed to update password. Please try again later.", 500);
  }
});

/**
 * Firebase Authentication Controller
 * Verifies Firebase ID Token, upserts user and device, and returns local tokens.
 */

export const firebaseAuth = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { idToken, deviceId, deviceType } = req.body;

  if (!idToken) throw createError("Firebase ID Token is required", 400);

  let decodedToken;
  try {
    decodedToken = await admin.auth().verifyIdToken(idToken);
  } catch (error) {
    throw createError("Invalid or expired Firebase token", 401);
  }

  const { uid } = decodedToken;
  const email = (decodedToken.email || "").toLowerCase();

  try {
    // START YOUR BACKEND LOGIC
    const result = await withTransaction(dbConnectionPromise, async (connection) => {
      
      // 1. Check if email already exists for a different UID
      const [emailCheck] = await connection.execute(
        "SELECT 1 FROM users WHERE email = ? AND id != ?", 
        [email, uid]
      );
      if (emailCheck.length > 0) {
        return { error: "Email is already associated with another account.", status: 409 };
      }

      // 3. Check/Insert User in MySQL
      const [users] = await connection.execute("SELECT * FROM users WHERE id = ?", [uid]);
      
      let user;
      if (users.length === 0) {
        // Create Stripe Customer
        let stripeCustomerId = users.length > 0 ? users[0].stripe_customer_id : null;
        
        if (!stripeCustomerId) {
          try {
            // 1. Check if customer already exists in Stripe by email to avoid duplicates
            if (email) {
              const customers = await stripeInstance.customers.list({ email, limit: 1 });
              if (customers.data.length > 0) {
                stripeCustomerId = customers.data[0].id;
              }
            }

            // 2. If not found, create new Stripe customer
            if (!stripeCustomerId) {
              const customer = await stripeInstance.customers.create({
                email: email || undefined,
                name: generateNameFromEmail(email),
                metadata: { firebaseUid: uid }
              });
              stripeCustomerId = customer.id;
            }
          } catch (stripeErr) {
            logger.error("Stripe customer operation failed", { error: stripeErr.message });
            // User mandate: "dont throw error dont proceed with next step"
            return { error: `Payment setup failed: ${stripeErr.message}`, status: 400 };
          }
        }

        if (users.length === 0) {
          // Create new user record in MySQL
          await connection.execute(
            `INSERT INTO users (id, email, stripe_customer_id) 
            VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE 
            email = VALUES(email), 
            stripe_customer_id = COALESCE(VALUES(stripe_customer_id), stripe_customer_id)`,
            [uid, email, stripeCustomerId]
          );
        } else {
          // Update existing user with missing stripe_customer_id
          await connection.execute(
            "UPDATE users SET stripe_customer_id = ? WHERE id = ?",
            [stripeCustomerId, uid]
          );
        }

        user = { id: uid, email };
      } else {
        user = users[0];
      }

      // 2. Generate local JWT tokens
      const { accessToken, refreshToken } = generateTokens(uid);
      setTokenCookie(res, refreshToken);

      // 3. Handle device registration (Always add no matter what)
      let currentDeviceCount = 0;
      if (deviceId) {
        const type = ['android', 'ios', 'web', 'tv'].includes(deviceType) ? deviceType : 'web';
        
        const now = new Date();
        await connection.execute(
          `INSERT INTO user_devices (user_id, device_id, device_type, rem_token, last_login) 
          VALUES (?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE 
          device_type = VALUES(device_type), 
          rem_token = VALUES(rem_token), 
          last_login = VALUES(last_login)`,
          [uid, deviceId, type, refreshToken, now]
        );
        
        // Get updated count
        const [[{ count }]] = await connection.execute(
          "SELECT COUNT(*) as count FROM user_devices WHERE user_id = ?",
          [uid]
        );
        currentDeviceCount = count;

        // Clear specific device and user devices list cache
        await Promise.all([
          clearCache(`user_session:${uid}:${deviceId}`),
          clearCache(`user_devices:${uid}`),
          clearCache(`user_profile:${uid}`),
          clearCache(`user_profiles:${uid}`)
        ]);

        // Handle profile creation for this device if it doesn't exist
        await connection.execute(
          `INSERT INTO user_profiles (user_id, device_id, profile_name) 
          VALUES (?, ?, ?)
          ON DUPLICATE KEY UPDATE profile_name = profile_name`,
          [uid, deviceId, 'Member']
        );
      }

        // 4. Check subscription status and device limit reason
        const isUserReviewer = isReviewer(email);
        let authReasonCode = null;

        const [subscriptions] = await connection.execute(
          `SELECT up.profile_name, up.profile_icon_url, s.status, s.current_period_end, s.stripe_subscription_id, p.plan_name, p.monthly_price, p.max_screens 
          FROM user_subscriptions s
          JOIN plans p ON s.plan_id = p.id
          LEFT JOIN user_profiles up ON up.user_id = s.user_id AND up.device_id = ?
          WHERE s.user_id = ? 
          ORDER BY s.id DESC LIMIT 1`,
          [deviceId, uid]
        );

        const sub = subscriptions[0];
        const nowTime = new Date();
        const isValidStatus = sub && ['active', 'trialing'].includes(sub.status);
        const isNotExpired = sub && new Date(sub.current_period_end) > nowTime;
        const hasActiveSub = (isValidStatus && isNotExpired) || isUserReviewer;

        if (hasActiveSub && !isUserReviewer) {
          const maxScreens = sub.max_screens;
          if (currentDeviceCount > maxScreens) {
            authReasonCode = 2; // Device limit reached but login allowed
          }
        }

        const userData = {
          ...user,
          profile_name: sub?.profile_name, 
          profile_icon_url: sub?.profile_icon_url || null,
          is_subscribed: hasActiveSub ? 1 : 0,
          subscription_details: sub ? {
              sub_id: sub.stripe_subscription_id,
              plan: sub.plan_name,
              expiry: sub.current_period_end,
              status: (isValidStatus && isNotExpired) ? sub.status : 'expired',
              amount: sub.monthly_price
          } : null
        };

        // Store essential user data in Redis for other controllers to use
        await redisClient.setex(`user_profile:${uid}`, 3600, JSON.stringify(userData));

      return {
        user: userData,
        accessToken,
        reasonCode: authReasonCode || 1
      };
    });

    if (result && result.error) {
      return res.status(result.status || 400).json({
        isSuccess: false,
        message: result.error,
        ...(result.reasonCode && { reasonCode: result.reasonCode })
      });
    }

    res.status(200).json({
      isSuccess: true,
      message: ReasonCode[1],
      data: result
    });

  } catch (backendError) {
    logger.error("Backend Auth Sync Failed", { uid, error: backendError.message });

    // Handle rollback logic for critical sync failures (e.g., MySQL down)
    try {
      const [check] = await dbConnectionPromise.execute("SELECT id FROM users WHERE id = ?", [uid]);
      if (check.length === 0) {
        await admin.auth().deleteUser(uid);
        logger.info(`Firebase user ${uid} rolled back due to backend sync failure.`);
      }
    } catch (rollbackError) {
      logger.error("Rollback failed", { uid, error: rollbackError.message });
    }

    const statusCode = backendError.statusCode || 500;
    res.status(statusCode).json({
      isSuccess: false,
      message: statusCode === 500 ? "Internal server error during authentication sync." : backendError.message
    });
  }
});


/**
 * Add auth for admin
 */

export const adminAuth = asyncHandler(async (req, res) => {
  handleValidationErrors(req);

  const { email, password } = req.body;

  // 1. Find admin by email
  const [admins] = await dbConnectionPromise.execute(
    "SELECT * FROM admin WHERE email = ? LIMIT 1",
    [email]
  );

  if (admins.length === 0) {
    throw createError("Invalid email or password", 401);
  }

  const adminUser = admins[0];

  // 2. Compare password
  const isMatch = await bcrypt.compare(password, adminUser.password);
  if (!isMatch) {
    throw createError("Invalid email or password", 401);
  }

  // 3. Generate tokens
  // Prefix admin ID to distinguish from regular users if necessary, 
  // but here we just use the ID. 
  // If the system expects regular user UIDs (strings from Firebase), 
  // we might need to handle this.
  const { accessToken, refreshToken } = generateTokens(adminUser.id);

  // 4. Update rem_token in database
  await dbConnectionPromise.execute(
    "UPDATE admin SET rem_token = ? WHERE id = ?",
    [refreshToken, adminUser.id]
  );

  // Clear admin session cache if any
  await clearCache(`admin_session:${adminUser.id}`);

  // 5. Set cookie and return response
  setTokenCookie(res, refreshToken);

  res.status(200).json({
    isSuccess: true,
    message: "Admin logged in successfully",
    token: accessToken
  });
});