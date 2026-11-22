import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { config } from "./config.js";
import { requireAuth, requireBusiness } from "./lib/auth.js";
import { GST_RATES, STATES } from "./lib/gst.js";
import { errorHandler } from "./lib/http.js";
import { agentRouter } from "./routes/agent.js";
import { aiRouter, UPLOAD_DIR } from "./routes/ai.js";
import { authRouter } from "./routes/auth.js";
import { businessRouter } from "./routes/business.js";
import { customersRouter } from "./routes/customers.js";
import { googlePublicRouter, googleRouter } from "./routes/googleConnect.js";
import { growthRouter } from "./routes/growth.js";
import { invoicesRouter } from "./routes/invoices.js";
import { automationsRouter, campaignsRouter, messagesRouter, storeRouter } from "./routes/marketing.js";
import { ordersRouter } from "./routes/orders.js";
import { productsRouter } from "./routes/products.js";
import { publicRouter } from "./routes/public.js";
import { reportsRouter } from "./routes/reports.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  // posters in /uploads are shown by the web/mobile apps and fetched by Facebook/Instagram
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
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
  app.use(express.json({ limit: "6mb" })); // poster images are uploaded as data URLs
  if (!config.isProd) app.use(morgan("dev"));
  app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d", fallthrough: false }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, name: "depioro-api" });
  });
  app.get("/api/meta", (_req, res) => {
    res.json({ states: STATES, gstRates: GST_RATES });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);
  app.use("/api/google", googlePublicRouter);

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
  app.use("/api/ai", ...authed, aiRouter);
  app.use("/api/ai", ...authed, growthRouter);
  app.use("/api/ai", ...authed, agentRouter);
  app.use("/api/google", ...authed, googleRouter);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });
  app.use(errorHandler);
  return app;
}
