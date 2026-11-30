
"use strict";

const express = require("express");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const CFB = require("cfb");

const {
  careerPublicUpload,
} = require("../src/middlewares/publicFormUpload.middleware");

const {
  createPublicFormHoneypot,
} = require("../src/middlewares/publicFormSpam.middleware");

// ======================================================
// CONFIGURATION
// ======================================================

const app = express();

const MB = 1024 * 1024;

const uploadDirectory = path.join(
  os.tmpdir(),
  "ultrastones-public-uploads"
);

const fixturesDirectory = path.join(
  __dirname,
  "fixtures"
);

const DOC_MIME = "application/msword";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const checkHoneypot = createPublicFormHoneypot({
  formName: "Career Upload Test",
  requireField: true,
  successMessage: "Application submitted successfully.",
});

let controllerCalls = 0;

// ======================================================
// ISOLATED TEST ENDPOINT
// No database, R2, email or production routes.
// ======================================================

app.post(
  "/test/career",
  careerPublicUpload,
  checkHoneypot,
  (req, res) => {
    controllerCalls++;

    return res.status(200).json({
      success: true,
      reachedController: true,
      files: Object.entries(req.files || {}).map(
        ([field, files]) => ({
          field,
          count: files.length,
          sizes: files.map((file) => file.size),
        })
      ),
    });
  }
);

// ======================================================
// GENERATE PDF TEST FIXTURE
// ======================================================

function createPdf() {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));

    pdf += `${index + 1} 0 obj\n`;
    pdf += `${object}\nendobj\n`;
  });

  const xref = Buffer.byteLength(pdf);

  pdf += `xref\n0 ${offsets.length}\n`;
  pdf += "0000000000 65535 f \n";

  for (const offset of offsets.slice(1)) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xref}\n%%EOF\n`;

  return Buffer.from(pdf);
}

const validPdf = createPdf();

// ======================================================
// FORM DATA HELPERS
// ======================================================

function createForm(honeypot = "") {
  const form = new FormData();

  if (honeypot !== null) {
    form.append("website_url", honeypot);
  }

  return form;
}

function addFile(
  form,
  field = "resume",
  content = validPdf,
  filename = "resume.pdf",
  mime = "application/pdf"
) {
  form.append(
    field,
    new Blob([content], { type: mime }),
    filename
  );

  return form;
}

// ======================================================
// TEMPORARY FILE CLEANUP VERIFICATION
// ======================================================

async function getUploadEntries() {
  try {
    return await fs.readdir(uploadDirectory);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function verifyCleanup(baseline) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const entries = await getUploadEntries();

    const remaining = entries.filter(
      (entry) => !baseline.includes(entry)
    );

    if (remaining.length === 0) {
      return;
    }

    await new Promise((resolve) =>
      setTimeout(resolve, 50)
    );
  }

  throw new Error(
    "Temporary upload directory was not cleaned up."
  );
}

// ======================================================
// LEGACY DOC FIXTURE MODIFICATION HELPER
// ======================================================

function modifyDoc(validDoc, modifier) {
  const document = CFB.read(
    Buffer.from(validDoc),
    { type: "buffer" }
  );

  const wordStream = CFB.find(
    document,
    "WordDocument"
  );

  if (!wordStream?.content) {
    throw new Error(
      "Test fixture WordDocument stream unavailable."
    );
  }

  wordStream.content = Buffer.from(
    wordStream.content
  );

  modifier(wordStream.content, document);

  return Buffer.from(
    CFB.write(document, {
      type: "buffer",
    })
  );
}

// ======================================================
// MAIN TEST RUNNER
// ======================================================

async function main() {
  const baseline = await getUploadEntries();

  // Load genuine Word document fixtures.

  const validDoc = await fs.readFile(
    path.join(
      fixturesDirectory,
      "test-resume.doc"
    )
  );

  const validDocx = await fs.readFile(
    path.join(
      fixturesDirectory,
      "test-resume.docx"
    )
  );

  // Start isolated local test server.

  const server = app.listen(0, "127.0.0.1");

  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/test/career`;

  let passed = 0;
  let failed = 0;

  // ====================================================
  // SHARED TEST FUNCTION
  // ====================================================

  async function test(
    name,
    body,
    expectedStatus,
    expectedController,
    headers = {}
  ) {
    const before = controllerCalls;

    try {
      const response = await fetch(url, {
        method: "POST",
        body,
        headers,
        signal: AbortSignal.timeout(15000),
      });

      const data = await response.json();

      assert.equal(
        response.status,
        expectedStatus,
        JSON.stringify(data)
      );

      assert.equal(
        controllerCalls - before,
        expectedController ? 1 : 0,
        "Unexpected controller execution."
      );

      await verifyCleanup(baseline);

      passed++;

      console.log(
        `PASS | ${name} | HTTP ${response.status} | Cleanup OK`
      );

    } catch (error) {
      failed++;

      console.error(
        `FAIL | ${name} | ${error.message}`
      );
    }
  }

  try {

    // ==================================================
    // PHASE B1 — ORIGINAL UPLOAD SECURITY TESTS
    // ==================================================

    console.log(
      "\n===== PUBLIC UPLOAD SECURITY TESTS =====\n"
    );

    // TEST 01 — Valid PDF resume.

    await test(
      "Valid PDF resume",
      addFile(createForm()),
      200,
      true
    );

    // TEST 02 — Valid resume and cover letter.

    const twoFiles = addFile(createForm());

    addFile(
      twoFiles,
      "cover_letter",
      validPdf,
      "cover-letter.pdf"
    );

    await test(
      "Valid resume and cover letter",
      twoFiles,
      200,
      true
    );

    // TEST 03 — Invalid extension.

    await test(
      "Invalid file extension",
      addFile(
        createForm(),
        "resume",
        Buffer.from("Invalid file"),
        "resume.exe",
        "application/octet-stream"
      ),
      400,
      false
    );

    // TEST 04 — Invalid MIME type.

    await test(
      "Invalid MIME type",
      addFile(
        createForm(),
        "resume",
        validPdf,
        "resume.pdf",
        "image/png"
      ),
      400,
      false
    );

    // TEST 05 — Fake PDF content.

    await test(
      "Fake PDF content",
      addFile(
        createForm(),
        "resume",
        Buffer.from("This is not a PDF")
      ),
      400,
      false
    );

    // TEST 06 — Empty file.

    await test(
      "Empty file",
      addFile(
        createForm(),
        "resume",
        Buffer.alloc(0)
      ),
      400,
      false
    );

    // TEST 07 — Oversized file.

    await test(
      "Oversized file",
      addFile(
        createForm(),
        "resume",
        Buffer.concat([
          validPdf,
          Buffer.alloc(11 * MB),
        ])
      ),
      413,
      false
    );

    // TEST 08 — Unexpected file field.

    await test(
      "Unexpected file field",
      addFile(
        createForm(),
        "unknown_file"
      ),
      400,
      false
    );

    // TEST 09 — Multiple resume files.

    const duplicateResume = addFile(createForm());

    addFile(
      duplicateResume,
      "resume",
      validPdf,
      "second-resume.pdf"
    );

    await test(
      "Multiple resume files",
      duplicateResume,
      400,
      false
    );

    // TEST 10 — Missing honeypot.

    await test(
      "Missing honeypot",
      addFile(createForm(null)),
      400,
      false
    );

    // TEST 11 — Filled honeypot.

    await test(
      "Filled honeypot",
      addFile(
        createForm("https://spam-test.example")
      ),
      200,
      false
    );

    // TEST 12 — Non-multipart request.

    await test(
      "Non-multipart request",
      JSON.stringify({ website_url: "" }),
      400,
      false,
      {
        "Content-Type": "application/json",
      }
    );

    // ==================================================
    // PHASE B2 — ADVANCED DOCUMENT TESTS
    // ==================================================

    console.log(
      "\n===== ADVANCED DOCUMENT TESTS =====\n"
    );

    // TEST 13 — Valid legacy DOC.

    await test(
      "Valid legacy DOC resume",
      addFile(
        createForm(),
        "resume",
        validDoc,
        "resume.doc",
        DOC_MIME
      ),
      200,
      true
    );

    // TEST 14 — Valid DOCX.

    await test(
      "Valid DOCX resume",
      addFile(
        createForm(),
        "resume",
        validDocx,
        "resume.docx",
        DOCX_MIME
      ),
      200,
      true
    );

    // TEST 15 — DOC resume and DOCX cover letter.

    const mixedDocuments = addFile(
      createForm(),
      "resume",
      validDoc,
      "resume.doc",
      DOC_MIME
    );

    addFile(
      mixedDocuments,
      "cover_letter",
      validDocx,
      "cover-letter.docx",
      DOCX_MIME
    );

    await test(
      "Valid DOC resume and DOCX cover letter",
      mixedDocuments,
      200,
      true
    );

    // TEST 16 — Fake DOC content.

    await test(
      "Fake DOC content",
      addFile(
        createForm(),
        "resume",
        Buffer.from("This is not a Word document"),
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 17 — Fake DOCX content.

    await test(
      "Fake DOCX content",
      addFile(
        createForm(),
        "resume",
        Buffer.from("This is not a DOCX document"),
        "resume.docx",
        DOCX_MIME
      ),
      400,
      false
    );

    // TEST 18 — DOCX renamed as DOC.

    await test(
      "DOCX renamed as DOC",
      addFile(
        createForm(),
        "resume",
        validDocx,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 19 — DOC renamed as DOCX.

    await test(
      "DOC renamed as DOCX",
      addFile(
        createForm(),
        "resume",
        validDoc,
        "resume.docx",
        DOCX_MIME
      ),
      400,
      false
    );

    // TEST 20 — Non-Word CFB container.

    const nonWordContainer =
      CFB.utils.cfb_new();

    CFB.utils.cfb_add(
      nonWordContainer,
      "Workbook",
      Buffer.alloc(4096, 0)
    );

    const nonWordBuffer = Buffer.from(
      CFB.write(nonWordContainer, {
        type: "buffer",
      })
    );

    await test(
      "Non-Word CFB renamed as DOC",
      addFile(
        createForm(),
        "resume",
        nonWordBuffer,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 21 — Invalid Word identifier.

    const invalidIdentifier = modifyDoc(
      validDoc,
      (content) => {
        content.writeUInt16LE(0x0000, 0);
      }
    );

    await test(
      "DOC with invalid Word identifier",
      addFile(
        createForm(),
        "resume",
        invalidIdentifier,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 22 — Encryption flag.

    const encryptedDoc = modifyDoc(
      validDoc,
      (content) => {
        const flags = content.readUInt16LE(10);

        content.writeUInt16LE(
          flags | 0x0100,
          10
        );
      }
    );

    await test(
      "DOC with encryption flag",
      addFile(
        createForm(),
        "resume",
        encryptedDoc,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 23 — Obfuscation flag.

    const obfuscatedDoc = modifyDoc(
      validDoc,
      (content) => {
        const flags = content.readUInt16LE(10);

        content.writeUInt16LE(
          flags | 0x8000,
          10
        );
      }
    );

    await test(
      "DOC with obfuscation flag",
      addFile(
        createForm(),
        "resume",
        obfuscatedDoc,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // TEST 24 — Missing required Word table.

    const missingTableDoc = modifyDoc(
      validDoc,
      (content, document) => {
        const flags = content.readUInt16LE(10);

        const tableName =
          flags & 0x0200
            ? "1Table"
            : "0Table";

        const tablePath =
          `${document.FullPaths[0]}${tableName}`;

        CFB.utils.cfb_del(
          document,
          tablePath
        );

        // Confirm fixture modification succeeded.

        if (CFB.find(document, tablePath)) {
          throw new Error(
            "Unable to remove required Word table."
          );
        }
      }
    );

    await test(
      "DOC missing required table stream",
      addFile(
        createForm(),
        "resume",
        missingTableDoc,
        "resume.doc",
        DOC_MIME
      ),
      400,
      false
    );

    // ==================================================
    // FINAL TEST RESULTS
    // ==================================================

    console.log("\n===== FINAL RESULTS =====");

    console.log("Passed:", passed);
    console.log("Failed:", failed);
    console.log("Total:", passed + failed);
    console.log("Controller calls:", controllerCalls);

    // Final cumulative cleanup verification.

    try {
      await verifyCleanup(baseline);

      console.log(
        "Final temporary cleanup: PASS"
      );

    } catch (error) {
      console.error(
        "Final temporary cleanup: FAIL",
        error.message
      );

      process.exitCode = 1;
    }

    if (
      failed > 0 ||
      passed !== 24 ||
      controllerCalls !== 5
    ) {
      process.exitCode = 1;
    }

  } finally {

    // Automatically shut down isolated test server.

    await new Promise((resolve) => {
      server.close(resolve);
      server.closeAllConnections();
    });
  }
}

// ======================================================
// EXECUTE TEST SUITE
// ======================================================

main().catch((error) => {
  console.error(
    "Test execution failed:",
    error
  );

  process.exitCode = 1;
});
