import admin from "./firebase.controllers.js";
import dbConnectionPromise from "../config/db.js";
import { clearCache } from "../utils/cache.js";
import { asyncHandler, sendSuccess } from '../utils/paginationHelper.js';
import { createError } from '../utils/validationHelper.js';
import Stripe from 'stripe';
import { STRIPE_SECRET_KEY } from '../config/env.js';
import logger from '../libs/logger.js';

const stripe = new Stripe(STRIPE_SECRET_KEY);

/**
 * Delete user account and cleanup associated data
 */
export const deleteAccount = asyncHandler(async (req, res) => {
  const user_id = req.user.id;
  const db = await dbConnectionPromise;

  // 1. Get user details for cleanup (Stripe customer ID)
  const [[user]] = await db.query(
    "SELECT stripe_customer_id FROM users WHERE id = ?",
    [user_id]
  );

  if (!user) {
    throw createError("User not found", 404);
  }

  // 2. Cleanup Stripe
  if (user.stripe_customer_id) {
    try {
      // This will also cancel any active subscriptions
      await stripe.customers.del(user.stripe_customer_id);
    } catch (err) {
      logger.error(`Failed to delete Stripe customer ${user.stripe_customer_id}:`, err.message);
    }
  }

  // 3. Delete from Firebase Auth
  try {
    await admin.auth().deleteUser(user_id);
  } catch (err) {
    // If the user is already deleted from Firebase, we don't want to stop the DB cleanup
    logger.warn(`Failed to delete Firebase user ${user_id}:`, err.message);
  }

  // 4. Delete from DB (Cascades will handle user_devices, user_profiles, user_subscriptions)
  const [result] = await db.query("DELETE FROM users WHERE id = ?", [user_id]);

  if (result.affectedRows === 0) {
    throw createError("Failed to delete account", 500);
  }

  // 5. Clear all Redis caches for this user
  await clearCache(`user_profiles:${user_id}`);
  await clearCache(`user_devices:${user_id}`);
  await clearCache(`user_session:${user_id}:*`);
  await clearCache(`user_auth:${user_id}`);
  await clearCache(`user_profile:${user_id}`);

  return sendSuccess(res, null, "Account deleted successfully");
});
