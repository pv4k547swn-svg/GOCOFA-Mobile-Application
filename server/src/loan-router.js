import { Router } from 'express';
import multer from 'multer';

import {
  approveLoanApplication,
  createLoanApplication,
  createLoanSchedulePdf,
  deleteLoanDraft,
  getLoanApplication,
  getLoanDocument,
  listLoanApplications,
  LoanWorkflowError,
  markLoanInstallmentPaid,
  parseCreateLoanApplicationInput,
  rejectLoanApplication,
  submitLoanApplication,
  uploadLoanDocument,
} from './loan-service.js';
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from './middleware/auth.js';

const router = Router();
const loanResource = 'module_loan_management';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 2, parts: 3 },
});

router.use(requireAuth);

function route(handler) {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof LoanWorkflowError) {
        response.status(error.status).json({ error: error.message });
        return;
      }
      next(error);
    }
  };
}

function isSafeSignatureSvg(buffer) {
  const source = buffer.toString('utf8');
  const prefix = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="240" viewBox="0 0 600 240">';
  const suffix = '</svg>';
  if (!source.startsWith(prefix) || !source.endsWith(suffix)) return false;
  const inner = source.slice(prefix.length, -suffix.length);
  const pathPattern =
    /<path d="([^"]*)" fill="none" stroke="#17243A" stroke-linecap="round" stroke-linejoin="round" stroke-width="4"\/>/g;
  let cursor = 0;
  let pathCount = 0;
  for (const match of inner.matchAll(pathPattern)) {
    if (match.index !== cursor) return false;
    cursor += match[0].length;
    pathCount += 1;
    const path = match[1];
    if (!/^M\d+(?:\.\d+)?,\d+(?:\.\d+)?(?: L\d+(?:\.\d+)?,\d+(?:\.\d+)?)+$/.test(path)) {
      return false;
    }
    for (const point of path.matchAll(/(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)/g)) {
      if (Number(point[1]) > 600 || Number(point[2]) > 240) return false;
    }
  }
  return pathCount > 0 && cursor === inner.length;
}

function getVerifiedDocumentType(file, documentType) {
  const bytes = file.buffer;
  const isPng =
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = bytes.length >= 3 && bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  const isPdf = bytes.length >= 5 && bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  const isSvg = bytes.length <= 512 * 1024 && isSafeSignatureSvg(bytes);

  if (
    ['farmer_id', 'guarantor_id'].includes(documentType) &&
    (isPng || isJpeg || isPdf)
  ) {
    if (isPng) return 'image/png';
    if (isJpeg) return 'image/jpeg';
    return 'application/pdf';
  }
  if (
    ['farmer_signature', 'guarantor_signature'].includes(documentType) &&
    (isPng || isJpeg || isSvg)
  ) {
    if (isPng) return 'image/png';
    if (isJpeg) return 'image/jpeg';
    return 'image/svg+xml';
  }
  return null;
}

function sanitizeFileName(name) {
  const baseName = name.split(/[\\/]/).at(-1) ?? 'loan-document';
  return baseName
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .trim()
    .slice(0, 160) || 'loan-document';
}

function isValidUuidParameter(value, label, response) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    response.status(400).json({ error: `${label} must be a valid UUID.` });
    return false;
  }
  return true;
}

router.get(
  '/farmers',
  requireAnyPermission(loanResource, ['read', 'create']),
  route(async (request, response) => {
    const rawSearch = request.query.search;
    if (rawSearch !== undefined && typeof rawSearch !== 'string') {
      response.status(400).json({ error: 'Search must be a single string value.' });
      return;
    }
    const search = rawSearch?.trim() ?? '';
    if (search.length > 100) {
      response.status(400).json({ error: 'Search must be no longer than 100 characters.' });
      return;
    }
    const result = await request.app.locals.pool.query(
      `SELECT id, full_name, phone_number
       FROM farmers
       WHERE $1 = '' OR full_name ILIKE '%' || $1 || '%'
             OR phone_number ILIKE '%' || $1 || '%'
       ORDER BY full_name
       LIMIT 100`,
      [search],
    );
    response.json({
      farmers: result.rows.map((farmer) => ({
        id: farmer.id,
        fullName: farmer.full_name,
        phoneNumber: farmer.phone_number,
      })),
    });
  }),
);

router.get(
  '/applications',
  requirePermission(loanResource, 'read'),
  route(async (request, response) => {
    response.json({
      applications: await listLoanApplications(request.app.locals.pool),
    });
  }),
);

router.post(
  '/applications',
  requirePermission(loanResource, 'create'),
  route(async (request, response) => {
    const input = parseCreateLoanApplicationInput(request.body);
    const application = await createLoanApplication(
      request.app.locals.pool,
      request.auth.userId,
      input,
    );
    response.status(201).json({ application });
  }),
);

router.get(
  '/applications/:applicationId/schedule.pdf',
  requirePermission(loanResource, 'read'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    const pdf = await createLoanSchedulePdf(
      request.app.locals.pool,
      request.params.applicationId,
    );
    response
      .set({
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="gocofa-loan-schedule-${request.params.applicationId}.pdf"`,
        'Cache-Control': 'private, no-store',
      })
      .send(pdf);
  }),
);

router.get(
  '/applications/:applicationId',
  requirePermission(loanResource, 'read'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    response.json({
      application: await getLoanApplication(
        request.app.locals.pool,
        request.params.applicationId,
      ),
    });
  }),
);

router.post(
  '/applications/:applicationId/submit',
  requirePermission(loanResource, 'create'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    await submitLoanApplication(request.app.locals.pool, request.params.applicationId);
    response.json({
      application: await getLoanApplication(
        request.app.locals.pool,
        request.params.applicationId,
      ),
    });
  }),
);

router.post(
  '/applications/:applicationId/approve',
  requirePermission(loanResource, 'update'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    await approveLoanApplication(
      request.app.locals.pool,
      request.params.applicationId,
      request.auth.userId,
    );
    response.json({
      application: await getLoanApplication(
        request.app.locals.pool,
        request.params.applicationId,
      ),
    });
  }),
);

router.post(
  '/applications/:applicationId/reject',
  requirePermission(loanResource, 'update'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    await rejectLoanApplication(
      request.app.locals.pool,
      request.params.applicationId,
      request.auth.userId,
      request.body?.reason,
    );
    response.json({
      application: await getLoanApplication(
        request.app.locals.pool,
        request.params.applicationId,
      ),
    });
  }),
);

router.delete(
  '/applications/:applicationId',
  requirePermission(loanResource, 'delete'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    await deleteLoanDraft(request.app.locals.pool, request.params.applicationId);
    response.json({ deletedApplicationId: request.params.applicationId });
  }),
);

router.post(
  '/applications/:applicationId/documents',
  requireAnyPermission(loanResource, ['create', 'update']),
  upload.single('file'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    if (!request.file) {
      response.status(400).json({ error: 'Choose a document or signature file.' });
      return;
    }
    const documentType = request.body?.documentType;
    const contentType = getVerifiedDocumentType(request.file, documentType);
    if (!contentType) {
      response.status(400).json({
        error: 'Upload a JPEG, PNG, or PDF ID, or a supported image signature.',
      });
      return;
    }
    const document = await uploadLoanDocument(
      request.app.locals.pool,
      request.auth.userId,
      request.params.applicationId,
      {
        documentType,
        farmerId: request.body?.farmerId || null,
        fileName: sanitizeFileName(request.file.originalname),
        contentType,
        fileData: request.file.buffer,
      },
    );
    response.status(201).json({ document });
  }),
);

router.get(
  '/documents/:documentId',
  requirePermission(loanResource, 'read'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.documentId, 'documentId', response)) return;
    const document = await getLoanDocument(
      request.app.locals.pool,
      request.params.documentId,
    );
    response
      .set({
        'Content-Type': document.content_type,
        'Content-Disposition': `attachment; filename="${sanitizeFileName(document.file_name)}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      })
      .send(document.file_data);
  }),
);

router.post(
  '/applications/:applicationId/installments/:installmentId/pay',
  requirePermission(loanResource, 'update'),
  route(async (request, response) => {
    if (!isValidUuidParameter(request.params.applicationId, 'applicationId', response)) return;
    if (!isValidUuidParameter(request.params.installmentId, 'installmentId', response)) return;
    await markLoanInstallmentPaid(
      request.app.locals.pool,
      request.params.applicationId,
      request.params.installmentId,
      request.auth.userId,
      request.body?.paymentReference,
    );
    response.json({
      application: await getLoanApplication(
        request.app.locals.pool,
        request.params.applicationId,
      ),
    });
  }),
);

router.use((error, _request, response, next) => {
  if (!(error instanceof multer.MulterError)) {
    next(error);
    return;
  }
  if (error.code === 'LIMIT_FILE_SIZE') {
    response.status(413).json({ error: 'Files must be 5 MB or smaller.' });
    return;
  }
  response.status(400).json({ error: 'Choose one file no larger than 5 MB.' });
});

export default router;
