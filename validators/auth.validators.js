import { body } from 'express-validator';

const noHtmlTags = (value) => {
    if (typeof value === 'string' && /<[^>]*>/g.test(value)) {
        throw new Error("HTML tags or scripts are not allowed");
    }
    return true;
};

export const firebaseAuthValidator = [
  body("idToken")
    .trim()
    .notEmpty()
    .withMessage("Firebase ID Token is required"),
  body("deviceId")
    .optional()
    .trim()
    .isLength({ max: 12 })
    .withMessage("Try again..."),
  body("deviceType")
    .optional()
    .toLowerCase()
    .isIn(['android', 'ios', 'web', 'tv'])
    .withMessage("Invalid device type")
];

export const otpValidator = {
	sendOTP: [
	    body("email")
	      .trim()
	      .notEmpty()
	      .withMessage("Email Address required")
	      .bail()
        .toLowerCase()
		  .isEmail()
		  .withMessage("Invalid email")
		  .normalizeEmail()
	]
};

export const forgotPasswordValidator = [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required")
    .bail()
    .isEmail()
    .withMessage("Invalid email format")
    .normalizeEmail()
];

export const verifyResetOTPValidator = [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required")
    .bail()
    .isEmail()
    .withMessage("Invalid email format")
    .normalizeEmail(),
  body("otp")
    .trim()
    .notEmpty()
    .withMessage("OTP is required")
    .bail()
    .matches(/^\d{6}$/)
    .withMessage("OTP must be 6 digits")
];

export const resetPasswordValidator = [
  body("resetToken")
    .trim()
    .notEmpty()
    .withMessage("Reset token is required"),
  body("newPassword")
    .trim()
    .notEmpty()
    .withMessage("New password is required")
    .bail()
    .isLength({ min: 8 })
    .withMessage("Password must be at least 8 characters")
];

export const adminLoginValidator = [
  body("email")
    .trim()
    .notEmpty()
    .withMessage("Email is required")
    .bail()
    .isEmail()
    .withMessage("Invalid email format")
    .normalizeEmail(),
  body("password")
    .trim()
    .notEmpty()
    .withMessage("Password is required")
    .bail()
    .isLength({ min: 8 })
    .withMessage("Password must be at least 8 characters")
    .bail()
    .custom(noHtmlTags)
];
