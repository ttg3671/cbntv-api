import { body } from 'express-validator';

export const logoutValidator = [
  body('device_id')
    .optional()
    .trim()
    .isString()
    .withMessage('Device ID must be a string')
];
