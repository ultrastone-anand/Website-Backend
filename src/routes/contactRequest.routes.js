
const router = require("express").Router();

const contactRequestController = require(
  "../controller/contactRequest.controller"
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
   CONTACT REQUEST — SPAM PROTECTION
========================================================= */

const contactRateLimiter = createPublicFormRateLimiter({
  formName: "Contact Request",
  limit: 5,
  windowMs: 15 * 60 * 1000,
});

const checkContactHoneypot = createPublicFormHoneypot({
  formName: "Contact Request",
  requireField: true,
  successMessage: "Contact request submitted successfully.",
});

/* =========================================================
   CONTACT REQUEST

   POST /api/contact-request

   Protection:
   1. Rate limiting
   2. Honeypot validation
   3. Google reCAPTCHA V3 verification
   4. Controller validation
   5. Microsoft Graph email service
========================================================= */

router.post(
  "/",
  contactRateLimiter,
  checkContactHoneypot,
  verifyRecaptcha("contact_request"),
  contactRequestController.createContactRequest
);

module.exports = router;
