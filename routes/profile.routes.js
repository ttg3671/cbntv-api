import { Router } from "express";
import * as profileControllers from "../controllers/profile.controllers.js";
import { profileValidator } from '../validators/profile.validators.js';
import authMiddleware from '../middleware/auth.middleware.js';

const profileRouter = Router();

profileRouter.use(authMiddleware);

profileRouter.get("/", profileControllers.getProfiles);
profileRouter.put("/:id", [...profileValidator.idParam, ...profileValidator.update], profileControllers.updateProfile);

export default profileRouter;
