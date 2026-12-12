import { Router, type IRouter } from "express";
import catalogRouter from "./catalog";
import gardeningAssistantRouter from "./gardening-assistant";
import healthRouter from "./health";
import ordersRouter from "./orders";
import stripeCheckoutRouter from "./stripe-checkout";

const router: IRouter = Router();

router.use(healthRouter);
router.use(catalogRouter);
router.use(gardeningAssistantRouter);
router.use(stripeCheckoutRouter);
router.use(ordersRouter);

export default router;
