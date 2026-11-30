
 // routes/career.routes.js

const router = require("express").Router();

const authenticate = require(
  "../middlewares/auth.middleware"
);

const careerController = require(
  "../controller/career.controller"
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
  careerPublicUpload,
  withPublicUploadCleanup,
} = require(
  "../middlewares/publicFormUpload.middleware"
);

// ======================================================
// CAREER APPLICATION — SPAM PROTECTION
// ======================================================

const careerRateLimiter = createPublicFormRateLimiter({
  formName: "Career Application",
  limit: 5,
  windowMs: 15 * 60 * 1000,
});

const checkCareerHoneypot = createPublicFormHoneypot({
  formName: "Career Application",
  requireField: true,
  successMessage: "Application submitted successfully.",
});

// ======================================================
// PUBLIC JOB ROUTES
// Keep specific routes before dynamic routes.
// ======================================================

// Get published career jobs
router.get(
  "/jobs",
  careerController.getPublishedJobs
);

// Get public filter options
router.get(
  "/jobs/filters",
  careerController.getPublicJobFilters
);

// Get published job by slug
router.get(
  "/jobs/:slug",
  careerController.getPublishedJobBySlug
);

// ======================================================
// PUBLIC APPLICATION ROUTES
//
// Protection:
// 1. Rate limiting
// 2. Google reCAPTCHA V3 verification
// 3. Secure multipart file upload
// 4. Honeypot validation
// 5. Existing controller validation
// 6. Temporary file cleanup
// ======================================================

// Submit job application or general resume
router.post(
  "/applications",
  careerRateLimiter,
  verifyRecaptcha("career_application"),
  careerPublicUpload,
  checkCareerHoneypot,
  withPublicUploadCleanup(
    careerController.submitApplication
  )
);

// ======================================================
// CMS JOB ROUTES
// ======================================================

// Get all jobs for CMS
router.get(
  "/admin/jobs",
  authenticate,
  careerController.getJobs
);

// Get CMS job statistics
router.get(
  "/admin/jobs/stats",
  authenticate,
  careerController.getJobStats
);

// Get single CMS job
router.get(
  "/admin/jobs/:jobId",
  authenticate,
  careerController.getJobById
);

// Create job
router.post(
  "/admin/jobs",
  authenticate,
  careerController.createJob
);

// Update complete job
router.put(
  "/admin/jobs/:jobId",
  authenticate,
  careerController.updateJob
);

// Partially update job
router.patch(
  "/admin/jobs/:jobId",
  authenticate,
  careerController.updateJob
);

// Update job status
router.patch(
  "/admin/jobs/:jobId/status",
  authenticate,
  careerController.updateJobStatus
);

// Archive job
router.delete(
  "/admin/jobs/:jobId",
  authenticate,
  careerController.archiveJob
);

// ======================================================
// CMS APPLICATION ROUTES
// ======================================================

// Get applications
router.get(
  "/admin/applications",
  authenticate,
  careerController.getApplications
);

// Get application statistics
router.get(
  "/admin/applications/stats",
  authenticate,
  careerController.getApplicationStats
);

// Get single application
router.get(
  "/admin/applications/:applicationId",
  authenticate,
  careerController.getApplicationById
);

// Update application
router.patch(
  "/admin/applications/:applicationId",
  authenticate,
  careerController.updateApplication
);

// Update application status
router.patch(
  "/admin/applications/:applicationId/status",
  authenticate,
  careerController.updateApplicationStatus
);

// Update internal notes
router.patch(
  "/admin/applications/:applicationId/notes",
  authenticate,
  careerController.updateApplicationNotes
);

// Delete application and resume files
router.delete(
  "/admin/applications/:applicationId",
  authenticate,
  careerController.deleteApplication
);

module.exports = router;
