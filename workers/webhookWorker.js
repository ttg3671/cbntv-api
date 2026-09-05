import { Worker } from 'bullmq';
import redisClient from '../config/redis.js';
import dbConnectionPromise from '../config/db.js';
import Stripe from 'stripe';
import { STRIPE_SECRET_KEY } from '../config/env.js';
import logger from '../libs/logger.js';
import { clearCache } from '../utils/cache.js';

const stripe = new Stripe(STRIPE_SECRET_KEY);

const invalidateUserCache = async (userId) => {
  if (!userId) return;
    try {
      // These are the primary caches for user/profile data which includes sub status
      await Promise.all([
        clearCache(`user_profile:${userId}`),
        clearCache(`user_profiles:${userId}`),
        clearCache(`user_subscriptions_list:${userId}:*`)
      ]);
       
      logger.info(`Invalidated profile and subscription caches for user: ${userId}`);
    } catch (err) {     
      logger.error(`Cache invalidation failed for user ${userId}: ${err.message}`);
    }
};

const getUserIdBySubscriptionId = async (db, stripeSubscriptionId) => {
  const [[sub]] = await db.query(
    "SELECT user_id FROM user_subscriptions WHERE stripe_subscription_id = ?",
    [stripeSubscriptionId]
  );
  return sub?.user_id;
};

const worker = new Worker('stripe-webhooks', async (job) => {
  const { event } = job.data;
  const db = await dbConnectionPromise;

  logger.info(`Processing Stripe event: ${event.type} [Job ID: ${job.id}]`);

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        if (session.mode === 'subscription') {
          const userId = session.metadata.user_id;
          const planId = session.metadata.plan_id;
          const stripeSubscriptionId = session.subscription;
          
          if (!userId || !planId || !stripeSubscriptionId) {
            logger.warn(`Missing metadata in checkout session: ${session.id}`);
            break;
          }

          const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
          let periodEnd = subscription.items?.data[0]?.current_period_end || null;
          
          await db.query(
            `INSERT INTO user_subscriptions 
            (user_id, plan_id, stripe_subscription_id, status, current_period_end) 
            VALUES (?, ?, ?, ?, FROM_UNIXTIME(?))
            ON DUPLICATE KEY UPDATE 
            status = VALUES(status), 
            current_period_end = VALUES(current_period_end),
            plan_id = VALUES(plan_id)`,
            [userId, planId, stripeSubscriptionId, subscription.status, periodEnd]
          );

          logger.info(`Inserted subscription for user ${userId}`);
          await invalidateUserCache(userId);
        }
        break;
      }

      case 'customer.subscription.created': {
        const subscription = event.data.object;
        let userId = subscription.metadata?.user_id;
        let planId = subscription.metadata?.plan_id;

        // If not in metadata, try to find user by stripe_customer_id
        if (!userId && subscription.customer) {
          const [[user]] = await db.query(
            "SELECT id FROM users WHERE stripe_customer_id = ?",
            [subscription.customer]
          );
          if (user) {
            userId = user.id;
          }
        }

        if (!userId) {
          logger.warn(`customer.subscription.created: No userId found for subscription ${subscription.id}`);
          break;
        }

        if (!planId) {
          const stripePriceId = subscription.items.data[0].price.id;
          const [[plan]] = await db.query("SELECT id FROM plans WHERE stripe_price_id = ?", [stripePriceId]);
          planId = plan?.id;
        }

        if (!planId) {
          logger.warn(`customer.subscription.created: No planId found for subscription ${subscription.id}`);
          break;
        }

        await db.query(
          `INSERT INTO user_subscriptions 
          (user_id, plan_id, stripe_subscription_id, status, current_period_end) 
          VALUES (?, ?, ?, ?, FROM_UNIXTIME(?))
          ON DUPLICATE KEY UPDATE 
          status = VALUES(status), 
          current_period_end = VALUES(current_period_end),
          plan_id = VALUES(plan_id)`,
          [userId, planId, subscription.id, subscription.status, subscription.items?.data[0]?.current_period_end]
        );

        logger.info(`Inserted subscription for user ${userId}`);
        await invalidateUserCache(userId);
        break;
      }

      case 'customer.subscription.updated': {
        const subscription = event.data.object;
        
        // Find our internal plan_id from the Stripe Price ID
        const stripePriceId = subscription.items.data[0].price.id;
        const [[plan]] = await db.query("SELECT id FROM plans WHERE stripe_price_id = ?", [stripePriceId]);

        await db.query(
          `UPDATE user_subscriptions SET 
          status = ?, 
          current_period_end = FROM_UNIXTIME(?),
          cancel_at_period_end = ?,
          plan_id = COALESCE(?, plan_id)
          WHERE stripe_subscription_id = ?`,
          [
            subscription.status, 
            subscription.items?.data[0]?.current_period_end || null, 
            subscription.cancel_at_period_end ? 1 : 0,
            plan?.id || null,
            subscription.id
          ]
        );

        const userId = await getUserIdBySubscriptionId(db, subscription.id);
        await invalidateUserCache(userId);
        break;
      }

      case 'customer.subscription.deleted': {
        const subscription = event.data.object;
        const userId = await getUserIdBySubscriptionId(db, subscription.id);
        
        await db.query(
          "UPDATE user_subscriptions SET status = 'canceled' WHERE stripe_subscription_id = ?",
          [subscription.id]
        );
        
        await invalidateUserCache(userId);
        break;
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object;
        if (invoice.subscription) {
          const subscription = await stripe.subscriptions.retrieve(invoice.subscription);
          
          await db.query(
            `UPDATE user_subscriptions SET 
            status = ?, 
            current_period_end = FROM_UNIXTIME(?) 
            WHERE stripe_subscription_id = ?`,
            [subscription.status, subscription.current_period_end || null, invoice.subscription]
          );
          
          const userId = await getUserIdBySubscriptionId(db, invoice.subscription);
          await invalidateUserCache(userId);
        }
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object;
        if (invoice.subscription) {
          await db.query(
            "UPDATE user_subscriptions SET status = 'past_due' WHERE stripe_subscription_id = ?",
            [invoice.subscription]
          );
          
          const userId = await getUserIdBySubscriptionId(db, invoice.subscription);
          await invalidateUserCache(userId);
          // Pro-Tip: Send a push notification through your API asking the user to confirm payment
          // logger.info(`Action Required: Payment authorization needed for user ${userId}`);
        }
        break;
      }
      
      default:
        logger.info(`Unhandled event type in worker: ${event.type}`);
    }
  } catch (error) {
    logger.error(`Error processing job ${job.id} (${event.type}): ${error.message}`);
    throw error; // Let BullMQ handle the retry
  }
}, { 
  connection: redisClient,
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 500 }
});

worker.on('completed', (job) => logger.info(`Stripe webhook job ${job.id} completed successfully`));
worker.on('failed', (job, err) => {
  logger.error(`Stripe webhook job ${job.id} failed: ${err.message}`);
  if (job.attemptsMade < job.opts.attempts) {
    logger.info(`Job ${job.id} will be retried (Attempt ${job.attemptsMade + 1} of ${job.opts.attempts})`);
  } else {
    logger.error(`Job ${job.id} has failed after all ${job.opts.attempts} attempts`);
  }
});

export default worker;
