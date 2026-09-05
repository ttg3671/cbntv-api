import { body, param } from 'express-validator';

export const deviceValidator = {
  remove: [
    param('device_id')
      .trim()
      .notEmpty()
      .withMessage('Current Device ID is required'),
    param('del_device_id')
      .trim()
      .notEmpty()
      .withMessage('Device to delete ID is required')
  ]
};
