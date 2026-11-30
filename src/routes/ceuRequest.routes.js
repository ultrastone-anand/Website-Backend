
const router = require("express").Router();

const ceuRequestController = require(
  "../controller/ceuRequest.controller"
);

const authenticate = require(
  "../middlewares/auth.middleware"
);

const verifyRecaptcha = require(
  "../middlewares/recaptcha.middleware"
);

const {
  createPublicFormRateLimiter,
  createPublicFormHoneypot,
} = require(
  "../middlewares/publicFormSpam.middleware"
);

/* =========================================================
   CEU REQUEST — SPAM PROTECTION
========================================================= */

const ceuRateLimiter = createPublicFormRateLimiter({
  formName: "CEU Request",
  limit: 5,
  windowMs: 15 * 60 * 1000,
});

const checkCeuHoneypot = createPublicFormHoneypot({
  formName: "CEU Request",
  requireField: true,
  successMessage: "CEU request submitted successfully.",
});

/* =========================================================
   PUBLIC - CREATE CEU REQUEST

   POST /api/ceu-request

   Protection:
   1. Rate limiting
   2. Honeypot validation
   3. Google reCAPTCHA V3 verification
   4. Controller validation
========================================================= */

router.post(
  "/",
  ceuRateLimiter,
  checkCeuHoneypot,
  verifyRecaptcha("ceu_request"),
  ceuRequestController.createCeuRequest
);

/* =========================================================
   CMS - GET REQUESTS
========================================================= */

router.get(
  "/",
  authenticate,
  ceuRequestController.getCeuRequests
);

/* =========================================================
   CMS - EXPORT EXCEL
========================================================= */

router.get(
  "/export",
  authenticate,
  ceuRequestController.exportCeuRequests
);

module.exports = router;
