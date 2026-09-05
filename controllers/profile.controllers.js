import dbConnectionPromise from "../config/db.js";
import { getOrSetCache, clearCache } from "../utils/cache.js";
import { asyncHandler, sendSuccess } from '../utils/paginationHelper.js';
import { handleValidationErrors, createError } from '../utils/validationHelper.js';

export const getProfiles = asyncHandler(async (req, res) => {
  const user_id = req.user.id;
  const cacheKey = `user_profiles:${user_id}`;

  const profiles = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;
    const [rows] = await db.query(
      "SELECT * FROM user_profiles WHERE user_id = ? ORDER BY created_at ASC LIMIT 1",
      [user_id]
    );
    return rows;
  }, 3600); // Cache for 1 hour

  return sendSuccess(res, { profiles });
});

export const updateProfile = asyncHandler(async (req, res) => {
  handleValidationErrors(req);

  const user_id = req.user.id;
  const { id } = req.params;
  const { profile_name, profile_icon_url } = req.body;

  const db = await dbConnectionPromise;

  const [result] = await db.query(
    "UPDATE user_profiles SET profile_name = COALESCE(?, profile_name), profile_icon_url = COALESCE(?, profile_icon_url) WHERE device_id = ? AND user_id = ?",
    [profile_name, profile_icon_url, id, user_id]
  );

  if (result.affectedRows === 0) {
    throw createError("Profile not found or unauthorized", 404);
  }

  await clearCache(`user_profiles:${user_id}`);

  return sendSuccess(res, null, "Profile updated successfully");
});
