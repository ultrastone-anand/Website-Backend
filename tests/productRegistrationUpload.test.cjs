
"use strict";

const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const MB = 1024 * 1024;

const sleep = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  /* =====================================================
     ISOLATED TEST ENVIRONMENT
  ===================================================== */

  const sandbox = await fs.mkdtemp(
    path.join(os.tmpdir(), "ultrastones-registration-test-")
  );

  process.env.TMPDIR = sandbox;

  const {
    registrationPublicUpload,
    withPublicUploadCleanup,
  } = require(
    "../src/middlewares/publicFormUpload.middleware"
  );

  const {
    createPublicFormHoneypot,
  } = require(
    "../src/middlewares/publicFormSpam.middleware"
  );

  const uploadDirectory = path.join(
    os.tmpdir(),
    "ultrastones-public-uploads"
  );

  const fixturesDirectory = path.join(
    __dirname,
    "fixtures"
  );

  const fixtures = {};

  const mimeTypes = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
  };

  let server;
  let passed = 0;
  let failed = 0;
  let controllerCalls = 0;

  try {
    /* ===================================================
       LOAD FIXTURES
    =================================================== */

    for (const extension of Object.keys(mimeTypes)) {
      fixtures[extension] = await fs.readFile(
        path.join(
          fixturesDirectory,
          `test-registration.${extension}`
        )
      );
    }

    const app = express();

    const checkHoneypot = createPublicFormHoneypot({
      formName: "Product Registration Upload Test",
      requireField: true,
      successMessage:
        "Product registration submitted successfully.",
    });

    /* ===================================================
       ISOLATED MOCK REGISTRATION CONTROLLER
    =================================================== */

    app.post(
      "/test/registration",

      registrationPublicUpload,

      checkHoneypot,

      withPublicUploadCleanup(
        async (req, res) => {
          controllerCalls++;

          const uploadedFiles = [];

          for (const [field, files] of Object.entries(
            req.files || {}
          )) {
            for (const file of files) {
              await fs.access(file.path);

              uploadedFiles.push({
                field,
                size: file.size,
                originalname: file.originalname,
              });
            }
          }

          return res.status(200).json({
            success: true,
            reachedController: true,
            files: uploadedFiles,
          });
        }
      )
    );

    app.use((error, req, res, next) => {
      if (res.headersSent) {
        return next(error);
      }

      return res.status(500).json({
        success: false,
        message: "Unexpected test server error.",
      });
    });

    /* ===================================================
       START ISOLATED SERVER
    =================================================== */

    server = app.listen(0, "127.0.0.1");

    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const URL =
      `http://127.0.0.1:${server.address().port}` +
      "/test/registration";

    /* ===================================================
       TEST HELPERS
    =================================================== */

    function createForm(honeypot = "") {
      const form = new FormData();

      if (honeypot !== null) {
        form.append("website_url", honeypot);
      }

      return form;
    }

    function addFile(
      form,
      field,
      extension,
      options = {}
    ) {
      const content =
        options.content ?? fixtures[extension];

      const filename =
        options.filename ??
        `test-file.${extension}`;

      const mime =
        options.mime ??
        mimeTypes[extension] ??
        "application/octet-stream";

      form.append(
        field,
        new Blob([content], { type: mime }),
        filename
      );

      return form;
    }

    function addInvoice(
      form,
      extension = "pdf",
      options = {}
    ) {
      return addFile(
        form,
        "purchase_invoice",
        extension,
        options
      );
    }

    function addPhoto(
      form,
      extension = "jpg",
      options = {}
    ) {
      return addFile(
        form,
        "installation_photos",
        extension,
        options
      );
    }

    function createSizedFile(content, size) {
      if (content.length > size) {
        throw new Error("Invalid fixture size.");
      }

      const buffer = Buffer.alloc(size);

      content.copy(buffer);

      return buffer;
    }

    async function getEntries() {
      try {
        return await fs.readdir(uploadDirectory);
      } catch (error) {
        if (error.code === "ENOENT") {
          return [];
        }

        throw error;
      }
    }

    async function verifyCleanup() {
      for (let i = 0; i < 100; i++) {
        const entries = await getEntries();

        if (entries.length === 0) {
          return;
        }

        await sleep(50);
      }

      throw new Error(
        "Temporary upload files were not removed."
      );
    }

    async function test(
      name,
      body,
      expectedStatus,
      expectedController,
      headers = {}
    ) {
      const before = controllerCalls;

      try {
        const response = await fetch(URL, {
          method: "POST",
          body,
          headers,
          signal: AbortSignal.timeout(30000),
        });

        const result = await response.json();

        assert.equal(
          response.status,
          expectedStatus,
          `Unexpected HTTP status: ${JSON.stringify(result)}`
        );

        assert.equal(
          controllerCalls - before,
          expectedController ? 1 : 0,
          "Unexpected controller execution."
        );

        assert.equal(
          Boolean(result.reachedController),
          expectedController
        );

        await verifyCleanup();

        passed++;

        console.log(
          `PASS | ${name} | HTTP ${response.status} | Cleanup OK`
        );

      } catch (error) {
        failed++;

        console.error(
          `FAIL | ${name} | ${error.message}`
        );

        // Stop if cleanup failed, so later tests
        // cannot hide a leaked temporary directory.

        await verifyCleanup();
      }
    }

    console.log(
      "\n===== PRODUCT REGISTRATION UPLOAD TESTS ====="
    );

    console.log("Test server:", URL);
    console.log("Isolated directory:", sandbox);

    /* ===================================================
       SECTION A — VALID INVOICE FORMATS
    =================================================== */

    console.log("\n===== VALID INVOICE FORMATS =====");

    // TEST 01–04

    for (const extension of [
      "pdf",
      "jpg",
      "jpeg",
      "png",
    ]) {
      await test(
        `Valid ${extension.toUpperCase()} invoice`,
        addInvoice(createForm(), extension),
        200,
        true
      );
    }

    /* ===================================================
       SECTION B — VALID INSTALLATION PHOTOS
    =================================================== */

    console.log("\n===== VALID PHOTO FORMATS =====");

    // TEST 05–08

    for (const extension of [
      "jpg",
      "jpeg",
      "png",
      "webp",
    ]) {
      const form = addInvoice(createForm());

      addPhoto(form, extension);

      await test(
        `Valid ${extension.toUpperCase()} installation photo`,
        form,
        200,
        true
      );
    }

    // TEST 09

    {
      const form = addInvoice(createForm());

      addPhoto(form, "jpg");
      addPhoto(form, "jpeg");
      addPhoto(form, "png");
      addPhoto(form, "webp");

      await test(
        "Invoice with mixed installation photo formats",
        form,
        200,
        true
      );
    }

    // TEST 10

    {
      const form = addInvoice(createForm());

      for (let i = 0; i < 10; i++) {
        addPhoto(form, "jpg", {
          filename: `photo-${i + 1}.jpg`,
        });
      }

      await test(
        "Maximum 10 installation photos",
        form,
        200,
        true
      );
    }

    /* ===================================================
       SECTION C — INVALID EXTENSIONS
    =================================================== */

    console.log("\n===== INVALID FILE EXTENSIONS =====");

    // TEST 11

    await test(
      "WEBP invoice not allowed",
      addInvoice(createForm(), "webp"),
      400,
      false
    );

    // TEST 12

    await test(
      "PDF installation photo not allowed",
      addPhoto(
        addInvoice(createForm()),
        "pdf"
      ),
      400,
      false
    );

    // TEST 13

    await test(
      "Executable invoice extension",
      addInvoice(createForm(), "pdf", {
        filename: "invoice.exe",
      }),
      400,
      false
    );

    // TEST 14

    await test(
      "SVG installation photo",
      addPhoto(
        addInvoice(createForm()),
        "png",
        {
          filename: "photo.svg",
          mime: "image/svg+xml",
        }
      ),
      400,
      false
    );

    /* ===================================================
       SECTION D — MIME TYPE AND FILE SIGNATURE
    =================================================== */

    console.log("\n===== MIME AND CONTENT VALIDATION =====");

    // TEST 15

    await test(
      "Incorrect invoice MIME type",
      addInvoice(createForm(), "pdf", {
        mime: "text/plain",
      }),
      400,
      false
    );

    // TEST 16

    await test(
      "Incorrect photo MIME type",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          mime: "application/pdf",
        }
      ),
      400,
      false
    );

    // TEST 17

    await test(
      "Fake PDF invoice content",
      addInvoice(createForm(), "pdf", {
        content: Buffer.from("Not a PDF document"),
      }),
      400,
      false
    );

    // TEST 18

    await test(
      "Fake JPG photo content",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: Buffer.from("Not an image"),
        }
      ),
      400,
      false
    );

    // TEST 19

    await test(
      "PNG renamed as PDF invoice",
      addInvoice(createForm(), "pdf", {
        content: fixtures.png,
      }),
      400,
      false
    );

    // TEST 20

    await test(
      "PDF renamed as JPG photo",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: fixtures.pdf,
        }
      ),
      400,
      false
    );

    // TEST 21

    await test(
      "JPG renamed as WEBP photo",
      addPhoto(
        addInvoice(createForm()),
        "webp",
        {
          content: fixtures.jpg,
        }
      ),
      400,
      false
    );

    // TEST 22

    await test(
      "Valid PDF with generic MIME type",
      addInvoice(createForm(), "pdf", {
        mime: "application/octet-stream",
      }),
      200,
      true
    );

    /* ===================================================
       SECTION E — EMPTY FILES
    =================================================== */

    console.log("\n===== EMPTY FILE VALIDATION =====");

    // TEST 23

    await test(
      "Empty purchase invoice",
      addInvoice(createForm(), "pdf", {
        content: Buffer.alloc(0),
      }),
      400,
      false
    );

    // TEST 24

    await test(
      "Empty installation photo",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: Buffer.alloc(0),
        }
      ),
      400,
      false
    );

    /* ===================================================
       SECTION F — FILE SIZE LIMITS
    =================================================== */

    console.log("\n===== FILE SIZE LIMITS =====");

    // TEST 25

    await test(
      "Invoice just below 15 MB",
      addInvoice(createForm(), "pdf", {
        content: createSizedFile(
          fixtures.pdf,
          15 * MB - 1
        ),
      }),
      200,
      true
    );

    // TEST 26

    await test(
      "Invoice above 15 MB",
      addInvoice(createForm(), "pdf", {
        content: createSizedFile(
          fixtures.pdf,
          15 * MB + 1
        ),
      }),
      413,
      false
    );

    // TEST 27

    await test(
      "Photo just below 10 MB",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: createSizedFile(
            fixtures.jpg,
            10 * MB - 1
          ),
        }
      ),
      200,
      true
    );

    // TEST 28

    await test(
      "Photo above 10 MB",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: createSizedFile(
            fixtures.jpg,
            10 * MB + 1
          ),
        }
      ),
      413,
      false
    );

    // TEST 29

    await test(
      "Photo above global 15 MB limit",
      addPhoto(
        addInvoice(createForm()),
        "jpg",
        {
          content: createSizedFile(
            fixtures.jpg,
            15 * MB + 1
          ),
        }
      ),
      413,
      false
    );

    /* ===================================================
       SECTION G — FILE COUNT AND FIELD RESTRICTIONS
    =================================================== */

    console.log("\n===== FILE COUNT AND FIELD LIMITS =====");

    // TEST 30

    {
      const form = addInvoice(createForm());

      addInvoice(form, "jpg");

      await test(
        "Multiple purchase invoices",
        form,
        400,
        false
      );
    }

    // TEST 31

    {
      const form = addInvoice(createForm());

      for (let i = 0; i < 11; i++) {
        addPhoto(form, "jpg");
      }

      await test(
        "More than 10 installation photos",
        form,
        400,
        false
      );
    }

    // TEST 32

    {
      const form = addInvoice(createForm());

      addFile(
        form,
        "unexpected_attachment",
        "pdf"
      );

      await test(
        "Unexpected upload field",
        form,
        400,
        false
      );
    }

    /* ===================================================
       SECTION H — HONEYPOT PROTECTION
    =================================================== */

    console.log("\n===== HONEYPOT PROTECTION =====");

    // TEST 33

    await test(
      "Missing honeypot with invoice",
      addInvoice(createForm(null)),
      400,
      false
    );

    // TEST 34

    await test(
      "Filled honeypot with invoice and photo",
      addPhoto(
        addInvoice(
          createForm("https://spam-test.example")
        )
      ),
      200,
      false
    );

    // TEST 35

    {
      const form = addInvoice(createForm());

      form.append("website_url", "");

      await test(
        "Duplicate honeypot fields",
        form,
        200,
        false
      );
    }

    /* ===================================================
       SECTION I — INVALID REQUEST FORMAT
    =================================================== */

    console.log("\n===== REQUEST FORMAT VALIDATION =====");

    // TEST 36

    await test(
      "Non-multipart JSON request",
      JSON.stringify({
        website_url: "",
      }),
      400,
      false,
      {
        "Content-Type": "application/json",
      }
    );

    /* ===================================================
       FINAL RESULTS
    =================================================== */

    console.log("\n===== FINAL RESULTS =====");

    console.log("Passed:", passed);
    console.log("Failed:", failed);
    console.log("Total:", passed + failed);
    console.log("Controller calls:", controllerCalls);

    await verifyCleanup();

    const remaining = await getEntries();

    console.log(
      "Remaining temporary entries:",
      remaining.length
    );

    console.log("Entries:", remaining);

    console.log("Final temporary cleanup: PASS");

    if (
      failed > 0 ||
      passed !== 36 ||
      controllerCalls !== 13 ||
      remaining.length !== 0
    ) {
      process.exitCode = 1;
    }

  } finally {
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }

    await fs.rm(sandbox, {
      recursive: true,
      force: true,
    });

    console.log(
      "\nIsolated test environment removed."
    );
  }
}

main().catch((error) => {
  console.error("Test execution failed:", error);

  process.exitCode = 1;
});
