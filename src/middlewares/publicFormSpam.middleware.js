
"use strict";

const rateLimit = require("express-rate-limit");

// ======================================================
// SHARED PUBLIC FORM RATE LIMITER
// ======================================================

const createPublicFormRateLimiter = ({
  formName = "Public form",
  limit = 5,
  windowMs = 15 * 60 * 1000,
} = {}) => {
  return rateLimit({
    windowMs,
    limit,

    standardHeaders: "draft-7",
    legacyHeaders: false,

    skipSuccessfulRequests: false,
    skipFailedRequests: false,

    handler: (req, res) => {
      console.warn(
        "[SPAM] Public form rate limit exceeded",
        {
          form: formName,
        }
      );

      return res.status(429).json({
        success: false,
        message:
          "Too many requests. Please wait 15 minutes before trying again.",
      });
    },
  });
};

// ======================================================
// SHARED PUBLIC FORM HONEYPOT
// ======================================================

const createPublicFormHoneypot = ({
  formName = "Public form",
  requireField = true,
  successMessage = "Request submitted successfully.",
} = {}) => {
  return (req, res, next) => {
    const body = req.body;

    // ==================================================
    // 1. VALIDATE REQUEST BODY
    // ==================================================

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid request body.",
      });
    }

    // ==================================================
    // 2. CHECK HONEYPOT FIELD
    // ==================================================

    const hasHoneypot =
      Object.prototype.hasOwnProperty.call(
        body,
        "website_url"
      );

    if (!hasHoneypot) {
      if (!requireField) {
        return next();
      }

      console.warn(
        "[SPAM] Honeypot field missing",
        {
          form: formName,
        }
      );

      return res.status(400).json({
        success: false,
        message:
          "Invalid form submission. Please refresh the page and try again.",
      });
    }

    // ==================================================
    // 3. VALIDATE HONEYPOT VALUE
    // ==================================================

    const value = body.website_url;

    if (
      typeof value !== "string" ||
      value.trim() !== ""
    ) {
      console.warn(
        "[SPAM] Honeypot triggered",
        {
          form: formName,
        }
      );

      // Fake success without database or email processing.

      return res.status(200).json({
        success: true,
        message: successMessage,
      });
    }

    // ==================================================
    // 4. REMOVE INTERNAL SECURITY FIELDS
    // ==================================================

    delete req.body.website_url;

    return next();
  };
};

// ======================================================
// EXPORTS
// ======================================================

module.exports = {
  createPublicFormRateLimiter,
  createPublicFormHoneypot,
};
