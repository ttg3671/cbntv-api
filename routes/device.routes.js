import { Router } from "express";
import * as deviceControllers from "../controllers/device.controllers.js";
import { deviceValidator } from '../validators/device.validators.js';
import authMiddleware from '../middleware/auth.middleware.js';

const deviceRouter = Router();

deviceRouter.use(authMiddleware);

deviceRouter.get("/", deviceControllers.getConnectedDevices);
deviceRouter.delete("/:device_id/:del_device_id", deviceValidator.remove, deviceControllers.removeDevice);

export default deviceRouter;
