import { body, check, param } from 'express-validator';

export const profileValidator = {
  update: [
    body('profile_name')
      .trim()
      .notEmpty()
      .withMessage('Provide name required')
      .isLength({ min: 2, max: 100 })
      .withMessage('Profile name must be between 2 and 100 characters'),
    body('profile_icon_url')
      .optional()
      .trim().isString()
      .withMessage('Invalid icon URL'),
  ],
  idParam: [
    param('id').trim().isString().withMessage('Invalid profile ID')
  ]
};
