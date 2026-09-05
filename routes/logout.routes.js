import { Router } from "express";
import { signOut } from "../controllers/logout.controllers.js";
import { logoutValidator } from "../validators/logout.validators.js";

const logoutRouter = Router();

logoutRouter.post("/", logoutValidator, signOut);

export default logoutRouter;
