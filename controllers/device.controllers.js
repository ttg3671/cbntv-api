import { ReasonCode } from "../utils/reasonCode.js";
import dbConnectionPromise from "../config/db.js";
import { getOrSetCache, clearCache } from "../utils/cache.js";
import { asyncHandler, sendSuccess } from '../utils/paginationHelper.js';
import { handleValidationErrors, createError } from '../utils/validationHelper.js';
import { isReviewer } from "../utils/authHelper.js";

/**
 * Get all connected devices for the authenticated user
 */
export const getConnectedDevices = asyncHandler(async (req, res) => {
  const user_id = req.user.id;
  const cacheKey = `user_devices:${user_id}`;

  const devices = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;
    const [rows] = await db.query(
      `SELECT ud.device_id, ud.device_type, ud.last_login, up.profile_name 
       FROM user_devices ud
       LEFT JOIN user_profiles up ON ud.user_id = up.user_id AND ud.device_id = up.device_id
       WHERE ud.user_id = ? 
       ORDER BY ud.last_login DESC`,
      [user_id]
    );
    return rows;
  }, 1800); // Cache for 30 minutes

  // Calculate devices to remove
  const db = await dbConnectionPromise;
  const [[user]] = await db.query("SELECT email FROM users WHERE id = ?", [user_id]);
  const isUserReviewer = isReviewer(user?.email);

  const [plans] = await db.query(
    `SELECT p.max_screens 
     FROM user_subscriptions s 
     JOIN plans p ON s.plan_id = p.id 
     WHERE s.user_id = ? AND s.status IN ('active', 'trialing') 
     AND s.current_period_end > NOW() 
     LIMIT 1`,
    [user_id]
  );

  const maxScreens = (plans.length > 0 && !isUserReviewer) ? plans[0].max_screens : Infinity;
  const toRemoveCount = Math.max(0, devices.length - maxScreens);

  return sendSuccess(res, { devices, toRemoveCount });
});

/**
 * Remove/Disconnect a specific device
 */
export const removeDevice = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const user_id = req.user.id;
  const { device_id, del_device_id } = req.params;

  // Prevent user from removing their current device
  if (device_id === del_device_id) {
    return res.status(403).json({
      isSuccess: false,
      message: ReasonCode[3],
      reasonCode: 3
    });
  }

  const db = await dbConnectionPromise;

  const [result] = await db.query(
    "DELETE FROM user_devices WHERE user_id = ? AND device_id = ?",
    [user_id, del_device_id]
  );

  if (result.affectedRows === 0) {
    throw createError("Device not found or unauthorized", 404);
  }

  // Clear relevant caches
  await clearCache(`user_devices:${user_id}`);
  await clearCache(`user_session:${user_id}:${del_device_id}`);

  return sendSuccess(res, null, "Device disconnected successfully");
});
