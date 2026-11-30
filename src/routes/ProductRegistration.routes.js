
"use strict";

const router = require("express").Router();

const authenticate = require(
  "../middlewares/auth.middleware"
);

const productRegistrationController = require(
  "../controller/ProductRegistration.controller"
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

const {
  registrationPublicUpload,
  withPublicUploadCleanup,
} = require(
  "../middlewares/publicFormUpload.middleware"
);

/* =========================================================
   PUBLIC FORM RATE LIMITER
========================================================= */

const registrationRateLimiter =
  createPublicFormRateLimiter({
    formName: "Product Registration",
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });

/* =========================================================
   PUBLIC FORM HONEYPOT
========================================================= */

const checkRegistrationHoneypot =
  createPublicFormHoneypot({
    formName: "Product Registration",
    requireField: true,
    successMessage:
      "Product registration submitted successfully.",
  });

/* =========================================================
   PUBLIC PRODUCT REGISTRATION ROUTES
========================================================= */

// Submit product registration

router.post(
  "/",

  // 1. Prevent excessive registration requests.

  registrationRateLimiter,

  // 2. Verify reCAPTCHA before processing uploaded files.

  verifyRecaptcha("product_registration"),

  // 3. Secure temporary file storage and validation.

  registrationPublicUpload,

  // 4. Validate honeypot after multipart parsing.

  checkRegistrationHoneypot,

  // 5. Execute registration controller and ensure
  //    temporary cleanup after processing completes.

  withPublicUploadCleanup(
    productRegistrationController.submitRegistration
  )
);

/* =========================================================
   CMS PRODUCT REGISTRATION ROUTES
========================================================= */

// Get registration statistics

router.get(
  "/stats",
  authenticate,
  productRegistrationController.getRegistrationStats
);

// Get all registrations

router.get(
  "/",
  authenticate,
  productRegistrationController.getRegistrations
);

// Get registration details

router.get(
  "/:registrationId",
  authenticate,
  productRegistrationController.getRegistrationById
);

// Update registration

router.patch(
  "/:registrationId",
  authenticate,
  productRegistrationController.updateRegistration
);

// Update registration status

router.patch(
  "/:registrationId/status",
  authenticate,
  productRegistrationController.updateRegistrationStatus
);

// Delete registration

router.delete(
  "/:registrationId",
  authenticate,
  productRegistrationController.deleteRegistration
);

/* =========================================================
   EXPORT
========================================================= */

module.exports = router;
