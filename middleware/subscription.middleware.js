import dbConnectionPromise from "../config/db.js";
import { createError } from "../utils/validationHelper.js";
import { asyncHandler } from "../utils/paginationHelper.js";
import { isReviewer } from "../utils/authHelper.js";

const subscriptionMiddleware = asyncHandler(async (req, res, next) => {
  const user_id = req.user?.id;

  if (!user_id) {
    throw createError("User not authenticated.", 401);
  }

  const db = await dbConnectionPromise;

  // Fetch email and subscription status
  const [[user]] = await db.query(
    `SELECT u.email, us.id as sub_id
     FROM users u
     LEFT JOIN user_subscriptions us 
       ON u.id = us.user_id 
       AND us.status IN ('active', 'trialing')
       AND us.current_period_end > NOW()
     WHERE u.id = ? LIMIT 1`,
    [user_id]
  );

  if (!user) {
    throw createError("User not found.", 404);
  }

  if (!user.sub_id && !isReviewer(user.email)) {
    throw createError("Active subscription required to access this content.", 403);
  }

  next();
});

export default subscriptionMiddleware;
