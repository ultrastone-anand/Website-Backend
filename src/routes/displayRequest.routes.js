
const router = require("express").Router();

const displayRequestController = require(
  "../controller/displayRequest.controller"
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
   DISPLAY REQUEST — SPAM PROTECTION
========================================================= */

const displayRateLimiter = createPublicFormRateLimiter({
  formName: "Display Request",
  limit: 5,
  windowMs: 15 * 60 * 1000,
});

const checkDisplayHoneypot = createPublicFormHoneypot({
  formName: "Display Request",
  requireField: true,
  successMessage: "Display request submitted successfully.",
});

/* =========================================================
   PUBLIC - CREATE DISPLAY REQUEST

   POST /api/display-request

   Protection:
   1. Rate limiting
   2. Honeypot validation
   3. Google reCAPTCHA V3 verification
   4. Controller validation
========================================================= */

router.post(
  "/",
  displayRateLimiter,
  checkDisplayHoneypot,
  verifyRecaptcha("display_request"),
  displayRequestController.createDisplayRequest
);

/* =========================================================
   CMS - GET DISPLAY REQUESTS
========================================================= */

router.get(
  "/",
  authenticate,
  displayRequestController.getDisplayRequests
);

/* =========================================================
   CMS - EXPORT DISPLAY REQUESTS
========================================================= */

router.get(
  "/export",
  authenticate,
  displayRequestController.exportDisplayRequests
);

module.exports = router;
