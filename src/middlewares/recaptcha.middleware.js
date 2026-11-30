
"use strict";

const RECAPTCHA_VERIFY_URL =
  "https://www.google.com/recaptcha/api/siteverify";

// ======================================================
// GOOGLE RECAPTCHA V3 VERIFICATION
// ======================================================

const verifyRecaptcha = (expectedAction) => {
  return async (req, res, next) => {
    try {
      // ================================================
      // 1. SERVER CONFIGURATION
      // ================================================

      const secretKey =
        process.env.RECAPTCHA_SECRET_KEY?.trim();

      const minScore = Number(
        process.env.RECAPTCHA_MIN_SCORE || "0.5"
      );

      const allowedHostnames = (
        process.env.RECAPTCHA_ALLOWED_HOSTNAMES || ""
      )
        .split(",")
        .map((hostname) =>
          hostname.trim().toLowerCase()
        )
        .filter(Boolean);

      if (
        !secretKey ||
        !Number.isFinite(minScore) ||
        minScore < 0 ||
        minScore > 1 ||
        allowedHostnames.length === 0
      ) {
        console.error(
          "[RECAPTCHA] Invalid server configuration"
        );

        return res.status(503).json({
          success: false,
          message:
            "Security verification is temporarily unavailable. Please try again later.",
        });
      }

      // ================================================
      // 2. EXTRACT TOKEN
      // ================================================

      const token =
        req.get("x-recaptcha-token") ||
        req.body?.recaptcha_token;

      if (
        typeof token !== "string" ||
        !token.trim() ||
        token.length > 8192
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Security verification is required. Please refresh the page and try again.",
        });
      }

      // ================================================
      // 3. VERIFY TOKEN WITH GOOGLE
      // ================================================

      const params = new URLSearchParams({
        secret: secretKey,
        response: token.trim(),
      });

      const response = await fetch(
        RECAPTCHA_VERIFY_URL,
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/x-www-form-urlencoded",
          },

          body: params.toString(),

          signal: AbortSignal.timeout(8000),
        }
      );

      if (!response.ok) {
        throw new Error(
          `reCAPTCHA service returned ${response.status}`
        );
      }

      const result = await response.json();

      // ================================================
      // 4. VERIFY SUCCESS
      // ================================================

      if (result.success !== true) {
        const errorCodes = Array.isArray(
          result["error-codes"]
        )
          ? result["error-codes"]
          : [];

        console.warn(
          "[RECAPTCHA] Token rejected",
          {
            action: expectedAction,
            errorCodes,
          }
        );

        if (
          errorCodes.includes("invalid-input-secret") ||
          errorCodes.includes("missing-input-secret")
        ) {
          return res.status(503).json({
            success: false,
            message:
              "Security verification is temporarily unavailable. Please try again later.",
          });
        }

        return res.status(403).json({
          success: false,
          message:
            "Security verification failed. Please try again.",
        });
      }

      // ================================================
      // 5. VERIFY ACTION
      // ================================================

      if (result.action !== expectedAction) {
        console.warn(
          "[RECAPTCHA] Action mismatch",
          {
            expected: expectedAction,
            received: result.action,
          }
        );

        return res.status(403).json({
          success: false,
          message:
            "Security verification failed. Please try again.",
        });
      }

      // ================================================
      // 6. VERIFY HOSTNAME
      // ================================================

      const hostname = String(
        result.hostname || ""
      ).toLowerCase();

      if (!allowedHostnames.includes(hostname)) {
        console.warn(
          "[RECAPTCHA] Hostname rejected",
          {
            hostname,
            action: expectedAction,
          }
        );

        return res.status(403).json({
          success: false,
          message:
            "Security verification failed. Please try again.",
        });
      }

      // ================================================
      // 7. VERIFY RISK SCORE
      // ================================================

      if (
        typeof result.score !== "number" ||
        !Number.isFinite(result.score) ||
        result.score < minScore ||
        result.score > 1
      ) {
        console.warn(
          "[RECAPTCHA] Risk score rejected",
          {
            action: expectedAction,
            score: result.score,
          }
        );

        return res.status(403).json({
          success: false,
          message:
            "Security verification failed. Please try again.",
        });
      }

      // ================================================
      // 8. VERIFICATION SUCCESSFUL
      // ================================================

      req.recaptcha = {
        verified: true,
        score: result.score,
        action: result.action,
        hostname,
      };

      return next();

    } catch (error) {
      console.error(
        "[RECAPTCHA] Verification service error",
        {
          action: expectedAction,
          message: error.message,
        }
      );

      return res.status(503).json({
        success: false,
        message:
          "Security verification is temporarily unavailable. Please try again later.",
      });
    }
  };
};

module.exports = verifyRecaptcha;
