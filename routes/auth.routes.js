import { Router } from "express";

import { otpValidator, firebaseAuthValidator, forgotPasswordValidator, resetPasswordValidator, verifyResetOTPValidator, adminLoginValidator } from '../validators/auth.validators.js';
import { firebaseAuth, sendOTP, forgotPassword, resetPassword, verifyResetOTP, adminAuth } from '../controllers/auth.controllers.js';

const authRouter = Router();

authRouter.post('/login', firebaseAuthValidator, firebaseAuth);
authRouter.post('/admin-login', adminLoginValidator, adminAuth);
authRouter.post('/send-otp', otpValidator.sendOTP, sendOTP);
authRouter.post('/forgot-password', forgotPasswordValidator, forgotPassword);
authRouter.post('/verify-reset-otp', verifyResetOTPValidator, verifyResetOTP);
authRouter.post('/reset-password', resetPasswordValidator, resetPassword);

export default authRouter;
