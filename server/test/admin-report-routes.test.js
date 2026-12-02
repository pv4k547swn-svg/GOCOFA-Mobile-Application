import assert from 'node:assert/strict';
import { once } from 'node:events';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import test from 'node:test';

process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-api-key';
process.env.CLOUDINARY_API_SECRET = 'test-api-secret';

const { createApp } = await import('../src/app.js');
const { adminReportModuleIds } = await import('../src/admin-report-service.js');

const adminId = '00000000-0000-4000-8000-000000000001';
const agentId = '00000000-0000-4000-8000-000000000002';

function tokenFor(userId) {
  return jwt.sign({}, process.env.JWT_SECRET, {
    subject: userId,
    issuer: 'gocofa-api',
    audience: 'gocofa-app',
    expiresIn: '1h',
  });
}

function createReportPool() {
  const reportQueries = [];
  return {
    reportQueries,
    async query(sql, values = []) {
      if (sql.includes("roles.name = 'admin'")) {
        const isAdmin = values[0] === adminId;
        return { rowCount: isAdmin ? 1 : 0, rows: isAdmin ? [{}] : [] };
      }
      reportQueries.push({ sql, values });
      if (sql.includes('COUNT(*)::int AS record_count')) {
        return { rowCount: 1, rows: [{ record_count: 1 }] };
      }
      return {
        rowCount: 1,
        rows: [{
          full_name: 'Sample Report Record',
          created_at: '2026-03-15T12:00:00.000Z',
        }],
      };
    },
  };
}

async function startReportServer(context, pool) {
  const server = createApp(pool).listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}/api/admin/reports`;
}

function requestBody(format, overrides = {}) {
  return {
    startDate: '2026-03-01',
    endDate: '2026-03-31',
    moduleIds: ['farmer-management'],
    format,
    ...overrides,
  };
}

test('admin report requests validate dates, modules, and format before querying data', async (context) => {
  const pool = createReportPool();
  const baseUrl = await startReportServer(context, pool);
  const headers = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
    Origin: 'http://localhost:8081',
  };

  const invalidDate = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('summary', { startDate: '2026-02-30' })),
  });
  assert.equal(invalidDate.status, 400);

  const unsupportedModule = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('summary', { moduleIds: ['unknown-module'] })),
  });
  assert.equal(unsupportedModule.status, 400);

  const unsupportedFormat = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('csv')),
  });
  assert.equal(unsupportedFormat.status, 400);
  assert.equal(pool.reportQueries.length, 0);
});

test('admin-only summary includes a count for each requested module and applies the date range', async (context) => {
  const pool = createReportPool();
  const baseUrl = await startReportServer(context, pool);
  const response = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenFor(adminId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody('summary', {
      moduleIds: [...adminReportModuleIds],
    })),
  });

  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.startDate, '2026-03-01');
  assert.equal(result.endDate, '2026-03-31');
  assert.equal(result.reports.length, adminReportModuleIds.length);
  assert.ok(result.reports.every((report) => report.recordCount === 1));
  assert.equal(pool.reportQueries.length, adminReportModuleIds.length);
  assert.ok(pool.reportQueries.every(({ values }) =>
    values[0] === '2026-03-01' && values[1] === '2026-03-31'));

  const denied = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenFor(agentId)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody('summary')),
  });
  assert.equal(denied.status, 403);
});

test('single-module PDF and batch Excel exports are branded and downloadable', async (context) => {
  const baseUrl = await startReportServer(context, createReportPool());
  const headers = {
    Authorization: `Bearer ${tokenFor(adminId)}`,
    'Content-Type': 'application/json',
    Origin: 'http://localhost:8081',
  };

  const pdfResponse = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('pdf')),
  });
  assert.equal(pdfResponse.status, 200);
  assert.match(pdfResponse.headers.get('content-type') ?? '', /application\/pdf/);
  assert.match(
    pdfResponse.headers.get('access-control-expose-headers') ?? '',
    /Content-Disposition/i,
  );
  assert.match(
    pdfResponse.headers.get('content-disposition') ?? '',
    /gocofa-report-2026-03-01-to-2026-03-31\.pdf/,
  );
  const pdfBytes = Buffer.from(await pdfResponse.arrayBuffer());
  assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdfBytes.includes(Buffer.from('/Subtype /Image')));

  const batchPdfResponse = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('pdf', {
      moduleIds: ['farmer-management', 'order-management'],
    })),
  });
  assert.equal(batchPdfResponse.status, 200);
  const batchPdfBytes = Buffer.from(await batchPdfResponse.arrayBuffer());
  const batchPdfPages = batchPdfBytes.toString('latin1').match(/\/Type \/Page\b/g) ?? [];
  assert.ok(batchPdfPages.length >= 3);

  const xlsxResponse = await fetch(baseUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(requestBody('xlsx', {
      moduleIds: ['farmer-management', 'order-management'],
    })),
  });
  assert.equal(xlsxResponse.status, 200);
  assert.match(
    xlsxResponse.headers.get('content-disposition') ?? '',
    /gocofa-reports-2026-03-01-to-2026-03-31\.xlsx/,
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await xlsxResponse.arrayBuffer()));
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), [
    'Summary',
    'Farmer Management',
    'Order Management',
  ]);
  assert.equal(workbook.getWorksheet('Summary')?.getImages().length, 1);
  assert.equal(workbook.getWorksheet('Farmer Management')?.getImages().length, 1);
});
