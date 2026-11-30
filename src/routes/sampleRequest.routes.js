
const router = require("express").Router();

const sampleRequestController = require(
  "../controller/sampleRequest.controller"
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
   SAMPLE REQUEST — SPAM PROTECTION
========================================================= */

const sampleRateLimiter = createPublicFormRateLimiter({
  formName: "Sample Request",
  limit: 5,
  windowMs: 15 * 60 * 1000,
});

const checkSampleHoneypot = createPublicFormHoneypot({
  formName: "Sample Request",
  requireField: true,
  successMessage: "Sample request submitted successfully.",
});

/* =========================================================
   PUBLIC - CREATE SAMPLE REQUEST

   POST /api/sample-requests

   Protection:
   1. Rate limiting
   2. Honeypot validation
   3. Google reCAPTCHA V3 verification
   4. Controller validation
========================================================= */

router.post(
  "/",
  sampleRateLimiter,
  checkSampleHoneypot,
  verifyRecaptcha("sample_request"),
  sampleRequestController.createSampleRequest
);

/* =========================================================
   CMS - GET REQUESTS
========================================================= */

router.get(
  "/",
  authenticate,
  sampleRequestController.getSampleRequests
);

/* =========================================================
   CMS - EXPORT EXCEL
========================================================= */

router.get(
  "/export",
  authenticate,
  sampleRequestController.exportSampleRequests
);

module.exports = router;
