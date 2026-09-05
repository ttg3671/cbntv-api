import { Router } from "express";
import { deleteAccount } from "../controllers/delete_account.controllers.js";
import authMiddleware from "../middleware/auth.middleware.js";

const deleteAccountRouter = Router();

deleteAccountRouter.delete("/", authMiddleware, deleteAccount);

export default deleteAccountRouter;
