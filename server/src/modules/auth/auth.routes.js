import { Router } from "express";
import * as c from "./auth.controller.js";
import * as v from "./auth.validation.js";
import { validate } from "../../middleware/validation.middleware.js";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { authRateLimit, otpRateLimit } from "../../middleware/rate-limit.middleware.js";

const r = Router();

r.post("/register", validate({ body: v.registerSchema }), c.register);
r.post("/login", authRateLimit, validate({ body: v.loginSchema }), c.login);
r.post("/otp/request", otpRateLimit, validate({ body: v.otpRequestSchema }), c.requestOtp);
r.post("/otp/verify", authRateLimit, validate({ body: v.otpVerifySchema }), c.verifyOtp);
r.post("/password/forgot", otpRateLimit, validate({ body: v.forgotPasswordSchema }), c.forgotPassword);
r.post("/password/reset", authRateLimit, validate({ body: v.resetPasswordSchema }), c.resetPassword);
r.post("/refresh", validate({ body: v.refreshSchema }), c.refresh);
r.post("/logout", requireAuth, validate({ body: v.refreshSchema }), c.logout);
r.post("/logout-all", requireAuth, c.logoutAll);
r.get("/me", requireAuth, c.me);

export default r;
