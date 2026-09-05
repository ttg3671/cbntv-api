import { body, query } from 'express-validator';

export const checkoutValidator = [
  body('plan_id')
    .notEmpty().withMessage('Plan ID is required')
    .isInt({ gt: 0 }).withMessage('Plan ID must be a positive integer'),
  body('device')
    .optional()
    .default('web')
    .toLowerCase()
    .isIn(['app', 'web'])
    .withMessage("Device is required")
];

export const cancelValidator = [
  body('subs_id')
    .notEmpty().withMessage('ID is required')
    .isString()
    .isLength({ max: 50 })
    .matches(/^sub_/)
    .withMessage('subs_id must be a positive integer')
];

export const statusValidator = [
  query('session_id')
    .optional()
    .isString().withMessage('session_id must be a string')
];
