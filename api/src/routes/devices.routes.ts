import express, { Router } from "express";
import {
  getAllDevices,
  getDevices,
  registerDevice,
} from "../controllers/devices.controller";
import { authMiddleware } from "../middleware/jwtAuth";

const router: express.Router = Router();

router.use(authMiddleware);

router.post("/register", registerDevice);
router.get("/all", getAllDevices);
router.get("/", getDevices);

export default router;
