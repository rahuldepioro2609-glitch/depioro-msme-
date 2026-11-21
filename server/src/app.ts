import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { config } from "./config.js";
import { requireAuth, requireBusiness } from "./lib/auth.js";
import { GST_RATES, STATES } from "./lib/gst.js";
import { errorHandler } from "./lib/http.js";
import { authRouter } from "./routes/auth.js";
import { businessRouter } from "./routes/business.js";
import { customersRouter } from "./routes/customers.js";
import { invoicesRouter } from "./routes/invoices.js";
import { automationsRouter, campaignsRouter, messagesRouter, storeRouter } from "./routes/marketing.js";
import { ordersRouter } from "./routes/orders.js";
import { productsRouter } from "./routes/products.js";
import { publicRouter } from "./routes/public.js";
import { reportsRouter } from "./routes/reports.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        // allow mobile apps / curl (no origin), configured web origins, and any localhost port in development
        if (!origin || config.corsOrigins.includes(origin) || (!config.isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
          return cb(null, true);
        }
        cb(new Error("Not allowed by CORS"));
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  if (!config.isProd) app.use(morgan("dev"));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "depioro-api" });
  });
  app.get("/api/meta", (_req, res) => {
    res.json({ states: STATES, gstRates: GST_RATES });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);

  app.use("/api/business", requireAuth, businessRouter);

  const authed = [requireAuth, requireBusiness];
  app.use("/api/customers", ...authed, customersRouter);
  app.use("/api/products", ...authed, productsRouter);
  app.use("/api/invoices", ...authed, invoicesRouter);
  app.use("/api/orders", ...authed, ordersRouter);
  app.use("/api/store", ...authed, storeRouter);
  app.use("/api/campaigns", ...authed, campaignsRouter);
  app.use("/api/automations", ...authed, automationsRouter);
  app.use("/api/messages", ...authed, messagesRouter);
  app.use("/api/reports", ...authed, reportsRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
