import dbConnectionPromise from "../config/db.js";
import { isReviewer } from "../utils/authHelper.js";
import { createError } from "../utils/validationHelper.js";

/**
 * Middleware to enforce device limits before playback
 * This check should be used on routes where the user "plays" a video
 */
const deviceLimitMiddleware = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const db = await dbConnectionPromise;

    // 1. Fetch user email to check if they are a reviewer
    const [[user]] = await db.query("SELECT email FROM users WHERE id = ?", [userId]);
    if (!user) {
      throw createError("User not found", 404);
    }

    if (isReviewer(user.email)) {
      return next(); // Reviewers have no limits
    }

    // 2. Fetch max_screens from active subscription
    const [plans] = await db.query(
      `SELECT p.max_screens 
       FROM user_subscriptions s 
       JOIN plans p ON s.plan_id = p.id 
       WHERE s.user_id = ? AND s.status IN ('active', 'trialing') 
       AND s.current_period_end > NOW() 
       LIMIT 1`,
      [userId]
    );

    // If no active plan, we might allow playback (or block based on business logic)
    // Here we assume playback requires an active plan with a limit
    if (plans.length === 0) {
       // Optional: Block if no active plan
       // throw createError("Active subscription required for playback", 403);
       return next();
    }

    const maxScreens = plans[0].max_screens;

    // 3. Count currently connected devices
    const [[{ deviceCount }]] = await db.query(
      "SELECT COUNT(*) as deviceCount FROM user_devices WHERE user_id = ?",
      [userId]
    );

    // 4. Enforce limit
    if (deviceCount > maxScreens) {
      const extraCount = deviceCount - maxScreens;
      return res.status(403).json({
        isSuccess: false,
        message: `Device limit exceeded. Please remove ${extraCount} device${extraCount > 1 ? 's' : ''} from your account settings to continue watching.`,
        reasonCode: 2,
        data: {
          currentDevices: deviceCount,
          maxAllowed: maxScreens,
          toRemove: extraCount
        }
      });
    }

    next();
  } catch (error) {
    next(error);
  }
};

export default deviceLimitMiddleware;
