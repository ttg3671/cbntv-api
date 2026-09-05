import dbConnectionPromise from "../config/db.js";
import { clearCache } from "../utils/cache.js";
import {
  handleValidationErrors,
  createError
} from "../utils/validationHelper.js";
import {
  asyncHandler
} from '../utils/paginationHelper.js';

export const signOut = asyncHandler(async (req, res) => {
  const refreshToken = req.cookies?.MTTYFI;

  if (!refreshToken) {
    return res.sendStatus(204); // No content
  }

  handleValidationErrors(req);

  const { device_id: body_device_id } = req.body;
  const db = await dbConnectionPromise; 

  // 1. Try to find if it's a regular user device session
  const [[device]] = await db.query(
    "SELECT user_id, device_id FROM user_devices WHERE rem_token = ?",
    [refreshToken]
  );

  if (device) {
    const { user_id, device_id: token_device_id } = device;
    const target_device_id = body_device_id || token_device_id;
    
    await db.query(
      "UPDATE user_devices SET rem_token = NULL WHERE user_id = ? AND device_id = ?",
      [user_id, target_device_id]
    );

    // Clear all relevant user caches
    await Promise.all([
      clearCache(`user_session:${user_id}:${target_device_id}`),
      clearCache(`user_devices:${user_id}`),
      clearCache(`user_profile:${user_id}`),
      clearCache(`user_profiles:${user_id}`)
    ]);
  } else {
    // 2. Try to find if it's an admin session
    const [[adminUser]] = await db.query(
      "SELECT id FROM admin WHERE rem_token = ?",
      [refreshToken]
    );

    if (adminUser) {
      await db.query(
        "UPDATE admin SET rem_token = NULL WHERE id = ?",
        [adminUser.id]
      );
      // Admin specific cache invalidation could go here if implemented
    }
  }

  // Always clear the cookie regardless of user type or if session found
  res.clearCookie("MTTYFI", {
    sameSite: "None",
    httpOnly: true,
    secure: true
  });
      
  return res.sendStatus(204);
});
