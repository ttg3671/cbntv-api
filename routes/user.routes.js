import { Router } from "express";
import * as userControllers from "../controllers/user.controllers.js";
import * as userValidators from "../validators/user.validators.js";
import authMiddleware, { optionalAuthMiddleware } from "../middleware/auth.middleware.js";
import subscriptionMiddleware from "../middleware/subscription.middleware.js";

const userRouter = Router();

// --- Plans ---
userRouter.get("/plans", userControllers.getPlans);

// --- Categories ---
userRouter.get("/categories", userValidators.paginationValidator, userControllers.getCategories);

// --- Home Discovery ---
userRouter.get("/home/sliders", userControllers.getSliders);
userRouter.get("/home/layout", userControllers.getHomepageLayout);

// --- Content ---
userRouter.get("/content/row/:id", [
    ...userValidators.idParamValidator, 
    ...userValidators.paginationValidator
], userControllers.getRowContent);

// --- Video Playback ---
// Static route must come before dynamic routes
userRouter.get("/content/video-url", [
    authMiddleware,
    subscriptionMiddleware,
    ...userValidators.videoUrlValidator
], userControllers.getVideoUrls);

// --- Content Details ---
userRouter.get("/content/:id", [
    ...userValidators.idParamValidator
], userControllers.getContentDetails);

userRouter.get("/content/:id/recommended", [
    ...userValidators.idParamValidator
], userControllers.getRecommendedContent);

// --- Video Playback ---

userRouter.get("/search", userValidators.searchValidator, userControllers.searchContent);

export default userRouter;
