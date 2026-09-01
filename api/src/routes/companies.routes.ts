import express, { Router } from "express";
import { getCompanies } from "../controllers/companies.controller";
import { authMiddleware } from "../middleware/jwtAuth";

const router: express.Router = Router();

router.use(authMiddleware);

router.get("/", getCompanies);

export default router;
