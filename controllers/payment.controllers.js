import { getOrSetCache, clearCache } from "../utils/cache.js";
import Stripe from "stripe";
import { isReviewer } from "../utils/authHelper.js";
import dbConnectionPromise from "../config/db.js";
import {
  STRIPE_SECRET_KEY,
  STRIPE_WEBHOOK_SECRET,
  BASE_URL1
} from "../config/env.js";

import {
  handleValidationErrors,
  createError
} from "../utils/validationHelper.js";

import {
  sendSuccess,
  asyncHandler,
  getCursorPaginationParams,
  getCursorResults,
  sendCursorPaginatedResponse
} from '../utils/paginationHelper.js';

import logger from "../libs/logger.js";
import { webhookQueue } from "../libs/queue.js";

const stripe = new Stripe(STRIPE_SECRET_KEY);

// ========== HELPER FUNCTIONS ==========

async function getCustomerByUserId(user_id) {
  const db = await dbConnectionPromise;
  const [[user]] = await db.query(
    "SELECT email FROM users WHERE id = ?",
    [user_id]
  );

  if (!user) {
    throw createError("User not found.", 404);
  }

  const customers = await stripe.customers.list({ email: user.email, limit: 1 });
  
  if (customers.data.length > 0) {
    return customers.data[0].id;
  }

  // Create customer if not exists
  const customer = await stripe.customers.create({
    email: user.email,
    metadata: { user_id: user_id.toString() }
  });
  
  return customer.id;
}

// ========== CONTROLLERS ==========

export const post_subscription_plan = asyncHandler(async (req, res) => {
  const plans = await getOrSetCache("active_plans", async () => {
    const db = await dbConnectionPromise;
    const [rows] = await db.query("SELECT * FROM plans WHERE is_active = TRUE");
    return rows;
  }, 3600); // Cache for 1 hour
  return sendSuccess(res, { plans });
});

export const post_subscription = asyncHandler(async (req, res) => {
  handleValidationErrors(req);

  const { plan_id, device } = req.body;
  const user_id = req.user.id;

  const db = await dbConnectionPromise;

  const [[plan]] = await db.query(
    "SELECT * FROM plans WHERE id = ? AND is_active = TRUE",
    [plan_id]
  );

  if (!plan) {
    throw createError("Invalid or inactive plan selected.", 400);
  }

  const customerId = await getCustomerByUserId(user_id);

  const [[existingSub]] = await db.query(
    `SELECT id
     FROM user_subscriptions
     WHERE user_id = ?
       AND status IN ('active', 'trialing')`,
    [user_id]
  );

  if (existingSub) {
    throw createError("You already have an active subscription.", 400);
  }

  const isApp = device === "app";

  const success_url = isApp
    ? "culturebox://payment-success?session_id={CHECKOUT_SESSION_ID}"
    : `${BASE_URL1}/payment-success?session_id={CHECKOUT_SESSION_ID}`;

  const cancel_url = isApp
    ? "culturebox://payment-cancel"
    : `${BASE_URL1}/payment-cancelled`;

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    payment_method_types: ["card"],
    customer: customerId,
    line_items: [
      {
        price: plan.stripe_price_id,
        quantity: 1,
      },
    ],
    metadata: {
      user_id: user_id.toString(),
      plan_id: plan_id.toString(),
    },
    success_url,
    cancel_url,
  });

  return sendSuccess(res, { url: session.url });
});

export const get_subscription_status = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { session_id } = req.query;
  const user_id = req.user.id;
  const db = await dbConnectionPromise;

  // 1. Try to find it in our Database first
  let [[subscription]] = await db.query(
    `SELECT us.*, p.monthly_price, p.plan_name FROM user_subscriptions us
     JOIN plans p ON us.plan_id = p.id
     WHERE us.user_id = ? ORDER BY us.id DESC LIMIT 1`,
    [user_id]
  );

  // 2. If NOT in DB, check Stripe Checkout Session directly
  if (!subscription) {
    const session = await stripe.checkout.sessions.retrieve(session_id);
    
    // If Stripe says it's paid, but our DB is empty, the webhook is likely still processing
    if (session.payment_status === 'paid') {
      return sendSuccess(res, {
        isActive: true,
        sub_id: null,
        amount: null,
        status: 'processing', // Tell frontend to show "Setting up your account..."
        message: "We're finalizing your subscription. This will take a moment.",
        plan: "Loading...",
        expiry: null
      });
    }
    throw createError("Subscription not found.", 404);
  }

  return sendSuccess(res, {
    isActive: ['active', 'trialing'].includes(subscription.status),
    sub_id: subscription?.stripe_subscription_id,
    status: subscription.status,
    plan: subscription.plan_name,
    amount: subscription.monthly_price,
    expiry: subscription.current_period_end
  });
});

export const get_user_subscriptions = asyncHandler(async (req, res) => {
  const user_id = req.user.id;
  const { limit, cursor } = getCursorPaginationParams(req.query);
  const cacheKey = `user_subscriptions_list:${user_id}:limit=${limit}:cursor=${cursor || 'none'}`;

  const data = await getOrSetCache(cacheKey, async () => {
    const db = await dbConnectionPromise;

    return await getCursorResults(
      db,
      `SELECT us.*, p.plan_name, p.monthly_price 
       FROM user_subscriptions us
       JOIN plans p ON us.plan_id = p.id
       WHERE us.user_id = ?`,
      [user_id],
      cursor,
      limit,
      'us.id'
    );
  }, 3600);

  return sendCursorPaginatedResponse(res, data.result, { nextCursor: data.nextCursor, hasMore: data.hasMore });
});

export const cancel_subscription = asyncHandler(async (req, res) => {
  handleValidationErrors(req);
  const { subs_id } = req.body;
  const user_id = req.user.id;

  const db = await dbConnectionPromise;

  const [[subscription]] = await db.query(
    "SELECT 1 FROM user_subscriptions WHERE stripe_subscription_id = ? AND user_id = ?",
    [subs_id, user_id]
  );

  if (!subscription) {
    throw createError("Subscription not found or unauthorized.", 404);
  }

  // Delete immediately in Stripe
  await stripe.subscriptions.cancel(subs_id);

  await db.query(
    "UPDATE user_subscriptions SET status = 'canceled' WHERE stripe_subscription_id = ?",
    [subs_id]
  );

  // Clear relevant caches
  await Promise.all([
    clearCache(`user_subscriptions_list:${user_id}:*`),
    clearCache(`user_profile:${user_id}`),
    clearCache(`user_profiles:${user_id}`)
  ]);

  return sendSuccess(res, { message: "Subscription cancelled successfully." });
});

export const stripe_webhook = async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    logger.error(`Webhook signature verification failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    // Add job to BullMQ queue
    await webhookQueue.add(event.type, { event }, {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 5000
      }
    });

    res.json({ received: true });
  } catch (error) {
    logger.error(`Error adding webhook to queue (${event.type}): ${error.message}`);
    res.status(500).json({ error: 'Failed to enqueue webhook' });
  }
};
