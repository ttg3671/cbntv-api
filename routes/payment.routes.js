import express from 'express';
import * as paymentController from '../controllers/payment.controllers.js';
import * as paymentValidators from '../validators/payment.validators.js';
import authMiddleware from '../middleware/auth.middleware.js';

const router = express.Router();

router.get('/plans', authMiddleware, paymentController.post_subscription_plan);
router.post('/checkout-session', authMiddleware, paymentValidators.checkoutValidator, paymentController.post_subscription);
router.get('/status', authMiddleware, paymentValidators.statusValidator, paymentController.get_subscription_status);
router.post('/cancel', authMiddleware, paymentValidators.cancelValidator, paymentController.cancel_subscription);
router.get('/my-subscriptions', authMiddleware, paymentController.get_user_subscriptions);

// Webhook must use express.raw({ type: 'application/json' }) which should be configured in app.js
router.post('/webhook', paymentController.stripe_webhook);

export default router;
