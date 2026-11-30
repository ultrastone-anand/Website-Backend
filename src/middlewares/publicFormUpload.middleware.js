
"use strict";

const multer = require("multer");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const fs = require("fs/promises");
const CFB = require("cfb");

// ======================================================
// CONFIGURATION
// ======================================================

const MB = 1024 * 1024;

const UPLOAD_DIRECTORY = path.join(
  os.tmpdir(),
  "ultrastones-public-uploads"
);

// ======================================================
// ALLOWED FILE TYPES
// ======================================================

const FILE_TYPES = {
  ".pdf": {
    mime: ["application/pdf"],
    detected: ["pdf"],
  },

  ".doc": {
    mime: [
      "application/msword",
      "application/x-ole-storage",
      "application/x-cfb",
    ],
    detected: ["doc", "cfb"],
  },

  ".docx": {
    mime: [
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ],
    detected: ["docx"],
  },

  ".jpg": {
    mime: ["image/jpeg"],
    detected: ["jpg"],
  },

  ".jpeg": {
    mime: ["image/jpeg"],
    detected: ["jpg"],
  },

  ".png": {
    mime: ["image/png"],
    detected: ["png"],
  },

  ".webp": {
    mime: ["image/webp"],
    detected: ["webp"],
  },
};

// ======================================================
// CAREER UPLOAD RULES
// ======================================================

const CAREER_RULES = {
  resume: {
    label: "Resume",
    extensions: [".pdf", ".doc", ".docx"],
    maxSize: 10 * MB,
    maxCount: 1,
  },

  cover_letter: {
    label: "Cover letter",
    extensions: [".pdf", ".doc", ".docx"],
    maxSize: 10 * MB,
    maxCount: 1,
  },
};

// ======================================================
// PRODUCT REGISTRATION UPLOAD RULES
// ======================================================

const REGISTRATION_RULES = {
  purchase_invoice: {
    label: "Purchase invoice",
    extensions: [".pdf", ".jpg", ".jpeg", ".png"],
    maxSize: 15 * MB,
    maxCount: 1,
  },

  installation_photos: {
    label: "Installation photo",
    extensions: [".jpg", ".jpeg", ".png", ".webp"],
    maxSize: 10 * MB,
    maxCount: 10,
  },
};

// ======================================================
// ERROR HELPER
// ======================================================

const createUploadError = (
  message,
  statusCode = 400
) => {
  const error = new Error(message);

  error.statusCode = statusCode;
  error.isPublicUploadError = true;

  return error;
};

// ======================================================
// CLIENT CONNECTION STATUS
// ======================================================

const isClientDisconnected = (req, res) => {
  return Boolean(
    req.aborted ||
    res.destroyed ||
    req.socket?.destroyed
  );
};

// ======================================================
// PRIVATE TEMPORARY FILE CLEANUP
// ======================================================

const cleanupPublicUploads = async (req) => {
  const directory = req.publicUploadDirectory;

  if (!directory) return;

  // Reuse an active cleanup operation to prevent
  // concurrent removal of the same directory.

  if (req.publicUploadCleanupPromise) {
    return req.publicUploadCleanupPromise;
  }

  req.publicUploadCleanupPromise = (async () => {
    try {
      await fs.rm(directory, {
        recursive: true,
        force: true,
      });

      req.publicUploadDirectory = null;

    } catch (error) {
      console.error(
        "[PUBLIC UPLOAD] Temporary cleanup failed",
        { code: error.code }
      );
    }
  })();

  try {
    await req.publicUploadCleanupPromise;
  } finally {
    req.publicUploadCleanupPromise = null;
  }
};

// ======================================================
// PUBLIC UPLOAD CONTROLLER WRAPPER
// ======================================================

const withPublicUploadCleanup = (controller) => {
  if (typeof controller !== "function") {
    throw new TypeError(
      "Public upload controller must be a function."
    );
  }

  return async (req, res, next) => {
    // Mark the controller as active so that response
    // events do not remove files while they are in use.

    req.publicUploadControllerActive = true;

    try {
      // Do not execute the controller if the client
      // disconnected before processing started.

      if (isClientDisconnected(req, res)) {
        return;
      }

      return await controller(req, res, next);

    } finally {
      req.publicUploadControllerActive = false;

      // Cleanup regardless of response status,
      // controller errors or client disconnection.

      await cleanupPublicUploads(req);
    }
  };
};

// ======================================================
// PRIVATE TEMPORARY STORAGE
// ======================================================

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    if (!req.publicUploadDirectory) {
      return callback(
        new Error("Upload directory unavailable")
      );
    }

    return callback(
      null,
      req.publicUploadDirectory
    );
  },

  filename: (req, file, callback) => {
    const extension = path
      .extname(file.originalname || "")
      .toLowerCase();

    const filename =
      `${crypto.randomUUID()}${extension}`;

    return callback(null, filename);
  },
});

// ======================================================
// FILE FILTER
// ======================================================

const createFileFilter = (rules) => {
  return (req, file, callback) => {
    const rule = rules[file.fieldname];

    if (!rule) {
      return callback(
        createUploadError("Unexpected file field.")
      );
    }

    const extension = path
      .extname(file.originalname || "")
      .toLowerCase();

    if (!rule.extensions.includes(extension)) {
      return callback(
        createUploadError(
          `Invalid ${rule.label} file type.`
        )
      );
    }

    const type = FILE_TYPES[extension];

    const mimeType = String(
      file.mimetype || ""
    ).toLowerCase();

    if (
      !type ||
      (
        !type.mime.includes(mimeType) &&
        mimeType !== "application/octet-stream"
      )
    ) {
      return callback(
        createUploadError(
          `Invalid ${rule.label} file format.`
        )
      );
    }

    return callback(null, true);
  };
};

// ======================================================
// LEGACY MICROSOFT WORD DOC VALIDATION
// ======================================================

const validateLegacyWordDocument = async (
  filePath
) => {
  try {
    const buffer = await fs.readFile(filePath);

    // Verify Compound File Binary signature.

    const expectedSignature = Buffer.from([
      0xd0, 0xcf, 0x11, 0xe0,
      0xa1, 0xb1, 0x1a, 0xe1,
    ]);

    if (
      buffer.length < 512 ||
      !buffer.subarray(0, 8).equals(expectedSignature)
    ) {
      return false;
    }

    // Parse the internal compound document.

    const document = CFB.read(buffer, {
      type: "buffer",
    });

    if (
      !Array.isArray(document.FullPaths) ||
      !Array.isArray(document.FileIndex)
    ) {
      return false;
    }

    const rootPath = document.FullPaths[0];

    if (!rootPath) {
      return false;
    }

    // Find an exact root-level document stream.

    const getRootStream = (name) => {
      const index = document.FullPaths.indexOf(
        `${rootPath}${name}`
      );

      if (index < 0) {
        return null;
      }

      const entry = document.FileIndex[index];

      if (
        !entry ||
        entry.type !== 2 ||
        !entry.content
      ) {
        return null;
      }

      return Buffer.from(entry.content);
    };

    // Verify the WordDocument stream.

    const wordDocument = getRootStream(
      "WordDocument"
    );

    if (
      !wordDocument ||
      wordDocument.length < 32
    ) {
      return false;
    }

    // Verify Microsoft Word FIB identifier.

    const wordIdentifier =
      wordDocument.readUInt16LE(0);

    if (wordIdentifier !== 0xa5ec) {
      return false;
    }

    // Inspect the Word document flags.

    const flags =
      wordDocument.readUInt16LE(10);

    const isEncrypted =
      Boolean(flags & 0x0100);

    const isObfuscated =
      Boolean(flags & 0x8000);

    // Reject encrypted or obfuscated documents.

    if (isEncrypted || isObfuscated) {
      return false;
    }

    // Identify the required Word table stream.

    const expectedTable =
      flags & 0x0200
        ? "1Table"
        : "0Table";

    const tableStream =
      getRootStream(expectedTable);

    if (
      !tableStream ||
      tableStream.length === 0
    ) {
      return false;
    }

    return true;

  } catch {
    // Reject malformed or unreadable documents.

    return false;
  }
};

// ======================================================
// ACTUAL FILE CONTENT VALIDATION
// ======================================================

const validateUploadedFiles = async (
  files,
  rules
) => {
  const { fileTypeFromFile } =
    await import("file-type");

  for (const [fieldName, fieldFiles] of
    Object.entries(files || {})) {

    const rule = rules[fieldName];

    if (!rule) {
      throw createUploadError(
        "Unexpected file field."
      );
    }

    for (const file of fieldFiles) {

      // Reject empty files.

      if (!file.size || file.size <= 0) {
        throw createUploadError(
          `${rule.label} cannot be empty.`
        );
      }

      // Enforce field-specific file size.

      if (file.size > rule.maxSize) {
        throw createUploadError(
          `${rule.label} exceeds the ${
            rule.maxSize / MB
          } MB file size limit.`,
          413
        );
      }

      const extension = path
        .extname(file.originalname || "")
        .toLowerCase();

      const expectedType =
        FILE_TYPES[extension];

      let detectedType;

      // Detect the actual file signature.

      try {
        detectedType = await fileTypeFromFile(
          file.path
        );
      } catch {
        throw createUploadError(
          `Unable to validate ${rule.label} file.`
        );
      }

      // Verify extension against detected content.

      if (
        !detectedType ||
        !expectedType ||
        !expectedType.detected.includes(
          detectedType.ext
        )
      ) {
        throw createUploadError(
          `${rule.label} content does not match its file extension.`
        );
      }

      // Additional validation for legacy DOC files.

      if (extension === ".doc") {
        const isValidWordDocument =
          await validateLegacyWordDocument(
            file.path
          );

        if (!isValidWordDocument) {
          throw createUploadError(
            `${rule.label} must be a valid, unencrypted Microsoft Word document.`
          );
        }
      }
    }
  }
};

// ======================================================
// SHARED PUBLIC UPLOAD FACTORY
// ======================================================

const createPublicUpload = (rules) => {
  const fields = Object.entries(rules).map(
    ([name, rule]) => ({
      name,
      maxCount: rule.maxCount,
    })
  );

  const maxFileSize = Math.max(
    ...Object.values(rules).map(
      (rule) => rule.maxSize
    )
  );

  const maxFiles = Object.values(rules).reduce(
    (total, rule) => total + rule.maxCount,
    0
  );

  const uploader = multer({
    storage,

    fileFilter: createFileFilter(rules),

    limits: {
      fileSize: maxFileSize,
      files: maxFiles,
      fields: 60,
      fieldSize: 64 * 1024,
      fieldNameSize: 100,
      parts: 60 + maxFiles,
      headerPairs: 200,
    },
  }).fields(fields);

  return async (req, res, next) => {
    // Reject requests that are already disconnected.

    if (isClientDisconnected(req, res)) {
      return;
    }

    // Require multipart/form-data.

    if (!req.is("multipart/form-data")) {
      return res.status(400).json({
        success: false,
        message: "Invalid upload request format.",
      });
    }

    // Track the upload and controller lifecycle.

    req.publicUploadProcessing = true;
    req.publicUploadControllerActive = false;

    try {
      await fs.mkdir(UPLOAD_DIRECTORY, {
        recursive: true,
        mode: 0o700,
      });

      req.publicUploadDirectory =
        await fs.mkdtemp(
          path.join(UPLOAD_DIRECTORY, "request-")
        );

      // Handle disconnection during directory creation.

      if (isClientDisconnected(req, res)) {
        req.publicUploadProcessing = false;

        await cleanupPublicUploads(req);

        return;
      }

      // Cleanup normal responses, including honeypot
      // rejection, when no upload or controller is active.

      const cleanupWhenIdle = () => {
        if (
          !req.publicUploadProcessing &&
          !req.publicUploadControllerActive
        ) {
          void cleanupPublicUploads(req);
        }
      };

      res.once("finish", cleanupWhenIdle);

      // Handle premature response closure without
      // deleting files during active processing.

      res.once("close", cleanupWhenIdle);

      uploader(req, res, async (error) => {
        try {
          if (error) {
            throw error;
          }

          // Handle disconnection after Multer finishes.

          if (isClientDisconnected(req, res)) {
            req.publicUploadProcessing = false;

            await cleanupPublicUploads(req);

            return;
          }

          // Validate actual uploaded file content.

          await validateUploadedFiles(
            req.files,
            rules
          );

          req.publicUploadProcessing = false;

          // Handle disconnection during file validation.

          if (isClientDisconnected(req, res)) {
            await cleanupPublicUploads(req);

            return;
          }

          // Continue to honeypot and wrapped controller.

          return next();

        } catch (uploadError) {
          req.publicUploadProcessing = false;

          await cleanupPublicUploads(req);

          // Do not send a response to a closed connection.

          if (
            res.headersSent ||
            isClientDisconnected(req, res)
          ) {
            return;
          }

          // Handle Multer upload errors.

          if (
            uploadError instanceof multer.MulterError
          ) {
            const sizeExceeded =
              uploadError.code === "LIMIT_FILE_SIZE";

            return res
              .status(sizeExceeded ? 413 : 400)
              .json({
                success: false,
                message: sizeExceeded
                  ? "Uploaded file exceeds the allowed size."
                  : "Invalid upload or upload limit exceeded.",
              });
          }

          // Handle known validation errors.

          if (uploadError.isPublicUploadError) {
            return res
              .status(uploadError.statusCode)
              .json({
                success: false,
                message: uploadError.message,
              });
          }

          // Handle unexpected processing errors.

          console.error(
            "[PUBLIC UPLOAD] Processing failed",
            { code: uploadError.code }
          );

          return res.status(500).json({
            success: false,
            message:
              "Unable to process uploaded files. Please try again.",
          });
        }
      });

    } catch (error) {
      req.publicUploadProcessing = false;

      await cleanupPublicUploads(req);

      console.error(
        "[PUBLIC UPLOAD] Initialization failed",
        { code: error.code }
      );

      if (
        res.headersSent ||
        isClientDisconnected(req, res)
      ) {
        return;
      }

      return res.status(500).json({
        success: false,
        message:
          "File upload is temporarily unavailable.",
      });
    }
  };
};

// ======================================================
// INITIALIZE PUBLIC UPLOAD MIDDLEWARES
// ======================================================

const careerPublicUpload =
  createPublicUpload(CAREER_RULES);

const registrationPublicUpload =
  createPublicUpload(REGISTRATION_RULES);

// ======================================================
// EXPORTS
// ======================================================

module.exports = {
  careerPublicUpload,
  registrationPublicUpload,
  cleanupPublicUploads,
  withPublicUploadCleanup,
};
