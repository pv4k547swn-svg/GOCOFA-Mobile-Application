import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const logoPath = fileURLToPath(new URL('./assets/GOCOFA.png', import.meta.url));

const reportDefinitions = [
  {
    id: 'user-management-roles',
    title: 'User Management and Roles',
    columns: [
      { key: 'full_name', label: 'Full name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'role', label: 'Role' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT users.full_name, users.email, users.phone,
                   roles.name AS role, users.created_at
            FROM users
            JOIN roles ON roles.id = users.role_id
            WHERE users.created_at >= $1::date
              AND users.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY users.created_at DESC, users.full_name`,
  },
  {
    id: 'farmer-management',
    title: 'Farmer Management',
    columns: [
      { key: 'full_name', label: 'Farmer' },
      { key: 'phone_number', label: 'Phone' },
      { key: 'district', label: 'District' },
      { key: 'chiefdom', label: 'Chiefdom' },
      { key: 'community', label: 'Community' },
      { key: 'cooperative_name', label: 'Cooperative' },
      { key: 'verification_status', label: 'Status' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT farmers.full_name, farmers.phone_number, farmers.district,
                   chiefdoms.name AS chiefdom, farmers.community,
                   farmers.cooperative_name, farmers.verification_status,
                   farmers.created_at
            FROM farmers
            JOIN chiefdoms ON chiefdoms.id = farmers.chiefdom_id
            WHERE farmers.created_at >= $1::date
              AND farmers.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY farmers.created_at DESC, farmers.full_name`,
  },
  {
    id: 'farm-gps-mapping',
    title: 'Farm and GPS Mapping',
    columns: [
      { key: 'farm_code', label: 'Farm code' },
      { key: 'farmer', label: 'Farmer' },
      { key: 'district', label: 'District' },
      { key: 'chiefdom', label: 'Chiefdom' },
      { key: 'area_hectares', label: 'Area (ha)' },
      { key: 'verification_status', label: 'Status' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT farms.farm_code, farmers.full_name AS farmer, farmers.district,
                   chiefdoms.name AS chiefdom, farms.area_hectares::float8 AS area_hectares,
                   farms.verification_status, farms.created_at
            FROM farms
            JOIN farmers ON farmers.id = farms.farmer_id
            JOIN chiefdoms ON chiefdoms.id = farmers.chiefdom_id
            WHERE farms.created_at >= $1::date
              AND farms.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY farms.created_at DESC, farms.farm_code`,
  },
  {
    id: 'field-officer-management',
    title: 'Field Officer Management',
    columns: [
      { key: 'full_name', label: 'Full name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT users.full_name, users.email, users.phone, users.created_at
            FROM users
            JOIN roles ON roles.id = users.role_id
            WHERE roles.name = 'field_officer'
              AND users.created_at >= $1::date
              AND users.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY users.created_at DESC, users.full_name`,
  },
  {
    id: 'buying-agent-management',
    title: 'Buying Agent Management',
    columns: [
      { key: 'full_name', label: 'Full name' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT users.full_name, users.email, users.phone, users.created_at
            FROM users
            JOIN roles ON roles.id = users.role_id
            WHERE roles.name = 'agent'
              AND users.created_at >= $1::date
              AND users.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY users.created_at DESC, users.full_name`,
  },
  {
    id: 'cocoa-purchasing',
    title: 'Cocoa Purchasing',
    columns: [
      { key: 'transaction_id', label: 'Transaction' },
      { key: 'farmer', label: 'Farmer' },
      { key: 'farm_code', label: 'Farm code' },
      { key: 'quantity_kg', label: 'Quantity (kg)' },
      { key: 'cost_per_kg', label: 'Price per kg' },
      { key: 'total_cost', label: 'Total cost' },
      { key: 'verification_status', label: 'Status' },
      { key: 'payment_method', label: 'Payment' },
      { key: 'created_at', label: 'Purchased' },
    ],
    query: `SELECT purchases.transaction_id, farmers.full_name AS farmer,
                   farms.farm_code, purchases.quantity_kg::float8 AS quantity_kg,
                   purchases.cost_per_kg::float8 AS cost_per_kg,
                   purchases.total_cost::float8 AS total_cost,
                   purchases.verification_status, purchases.payment_method,
                   purchases.created_at
            FROM cocoa_purchases AS purchases
            JOIN farmers ON farmers.id = purchases.farmer_id
            LEFT JOIN farms ON farms.id = purchases.farm_id
            WHERE purchases.created_at >= $1::date
              AND purchases.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY purchases.created_at DESC, purchases.transaction_id`,
  },
  {
    id: 'inventory-management',
    title: 'Inventory Management',
    columns: [
      { key: 'receipt_number', label: 'Receipt' },
      { key: 'transaction_id', label: 'Transaction' },
      { key: 'farmer', label: 'Farmer' },
      { key: 'quantity_kg', label: 'Quantity (kg)' },
      { key: 'total_cost', label: 'Total cost' },
      { key: 'received_at', label: 'Received' },
    ],
    query: `SELECT receipts.receipt_number, purchases.transaction_id,
                   farmers.full_name AS farmer,
                   purchases.quantity_kg::float8 AS quantity_kg,
                   purchases.total_cost::float8 AS total_cost, receipts.received_at
            FROM inventory_receipts AS receipts
            JOIN cocoa_purchases AS purchases ON purchases.id = receipts.purchase_id
            JOIN farmers ON farmers.id = purchases.farmer_id
            WHERE receipts.received_at >= $1::date
              AND receipts.received_at < ($2::date + INTERVAL '1 day')
            ORDER BY receipts.received_at DESC, receipts.receipt_number`,
  },
  {
    id: 'product-management',
    title: 'Product Management',
    columns: [
      { key: 'product_code', label: 'Product code' },
      { key: 'name', label: 'Product' },
      { key: 'verification_status', label: 'Status' },
      { key: 'available', label: 'Available' },
      { key: 'quantity_kg', label: 'Quantity (kg)' },
      { key: 'price_per_kg', label: 'Price per kg' },
      { key: 'origin_district', label: 'District' },
      { key: 'created_at', label: 'Submitted' },
    ],
    query: `SELECT products.product_code, products.name,
                   products.verification_status, products.available,
                   products.quantity_kg::float8 AS quantity_kg,
                   products.price_per_kg::float8 AS price_per_kg,
                   products.origin_district, products.created_at
            FROM products
            WHERE products.created_at >= $1::date
              AND products.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY products.created_at DESC, products.product_code`,
  },
  {
    id: 'market-place',
    title: 'Market Place',
    columns: [
      { key: 'product_code', label: 'Product code' },
      { key: 'name', label: 'Product' },
      { key: 'quantity_kg', label: 'Quantity (kg)' },
      { key: 'price_per_kg', label: 'Price per kg' },
      { key: 'origin_district', label: 'District' },
      { key: 'created_at', label: 'Listed' },
    ],
    query: `SELECT products.product_code, products.name,
                   products.quantity_kg::float8 AS quantity_kg,
                   products.price_per_kg::float8 AS price_per_kg,
                   products.origin_district, products.created_at
            FROM products
            WHERE products.verification_status = 'verified'
              AND products.available = TRUE
              AND products.created_at >= $1::date
              AND products.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY products.created_at DESC, products.product_code`,
  },
  {
    id: 'customer-management',
    title: 'Customer Management',
    columns: [
      { key: 'full_name', label: 'Customer' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'orders_in_period', label: 'Orders in period' },
      { key: 'order_value_in_period', label: 'Order value in period' },
      { key: 'created_at', label: 'Registered' },
    ],
    query: `SELECT users.full_name, users.email, users.phone,
                   COUNT(orders.id)::int AS orders_in_period,
                   COALESCE(SUM(orders.total_cost), 0)::float8 AS order_value_in_period,
                   users.created_at
            FROM users
            JOIN roles ON roles.id = users.role_id
            LEFT JOIN marketplace_order_requests AS orders
              ON orders.buyer_id = users.id
             AND orders.created_at >= $1::date
             AND orders.created_at < ($2::date + INTERVAL '1 day')
            WHERE roles.name = 'user'
              AND users.created_at >= $1::date
              AND users.created_at < ($2::date + INTERVAL '1 day')
            GROUP BY users.id
            ORDER BY users.created_at DESC, users.full_name`,
  },
  {
    id: 'order-management',
    title: 'Order Management',
    columns: [
      { key: 'order_number', label: 'Order' },
      { key: 'customer', label: 'Customer' },
      { key: 'product_name', label: 'Product' },
      { key: 'quantity_kg', label: 'Quantity (kg)' },
      { key: 'total_cost', label: 'Total cost' },
      { key: 'status', label: 'Status' },
      { key: 'created_at', label: 'Ordered' },
    ],
    query: `SELECT orders.order_number, users.full_name AS customer,
                   orders.product_name, orders.quantity_kg::float8 AS quantity_kg,
                   orders.total_cost::float8 AS total_cost, orders.status,
                   orders.created_at
            FROM marketplace_order_requests AS orders
            JOIN users ON users.id = orders.buyer_id
            WHERE orders.created_at >= $1::date
              AND orders.created_at < ($2::date + INTERVAL '1 day')
            ORDER BY orders.created_at DESC, orders.order_number`,
  },
  {
    id: 'notifications-audit-logs',
    title: 'Notifications & Audit Logs',
    columns: [
      { key: 'record_type', label: 'Record type' },
      { key: 'title', label: 'Title / action' },
      { key: 'actor', label: 'Actor' },
      { key: 'actor_role', label: 'Role' },
      { key: 'action', label: 'Action' },
      { key: 'resource', label: 'Resource / audience' },
      { key: 'details', label: 'Details' },
      { key: 'created_at', label: 'Date' },
    ],
    query: `SELECT 'alert'::text AS record_type,
                   notifications.title,
                   notifications.created_by_name AS actor,
                   COALESCE(roles.name, 'unknown')::text AS actor_role,
                   'send'::text AS action,
                   notifications.audience::text AS resource,
                   jsonb_build_object(
                     'message', notifications.message,
                     'recipientCount', COUNT(recipients.user_id),
                     'readCount', COUNT(recipients.read_at)
                   )::text AS details,
                   notifications.created_at
            FROM notifications
            LEFT JOIN users ON users.id = notifications.created_by
            LEFT JOIN roles ON roles.id = users.role_id
            LEFT JOIN notification_recipients AS recipients
              ON recipients.notification_id = notifications.id
            WHERE notifications.created_at >= $1::date
              AND notifications.created_at < ($2::date + INTERVAL '1 day')
            GROUP BY notifications.id, roles.name
            UNION ALL
            SELECT 'audit'::text AS record_type,
                   audit_logs.action::text AS title,
                   audit_logs.actor_name AS actor,
                   audit_logs.actor_role,
                   audit_logs.action::text AS action,
                   audit_logs.resource,
                   jsonb_build_object(
                     'route', audit_logs.route_pattern,
                     'resourceId', audit_logs.resource_id,
                     'method', audit_logs.request_method,
                     'statusCode', audit_logs.status_code,
                     'changedFields', audit_logs.changed_fields
                   )::text AS details,
                   audit_logs.created_at
            FROM audit_logs
            WHERE audit_logs.created_at >= $1::date
              AND audit_logs.created_at < ($2::date + INTERVAL '1 day')
            UNION ALL
            SELECT 'order_status'::text AS record_type,
                   orders.order_number AS title,
                   users.full_name AS actor,
                   'user'::text AS actor_role,
                   orders.status::text AS action,
                   'marketplace_order_requests'::text AS resource,
                   jsonb_build_object(
                     'product', orders.product_name,
                     'readAt', orders.customer_read_at
                   )::text AS details,
                   orders.reviewed_at AS created_at
            FROM marketplace_order_requests AS orders
            JOIN users ON users.id = orders.buyer_id
            WHERE orders.status IN ('confirmed', 'rejected')
              AND orders.reviewed_at >= $1::date
              AND orders.reviewed_at < ($2::date + INTERVAL '1 day')
            ORDER BY created_at DESC, record_type, title`,
  },
];

const definitionsById = new Map(reportDefinitions.map((definition) => [definition.id, definition]));

export const adminReportModuleIds = reportDefinitions.map((definition) => definition.id);

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parseAdminReportInput(body) {
  const { startDate, endDate, moduleIds, format } = body ?? {};
  if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    return { error: 'startDate and endDate must be valid dates in YYYY-MM-DD format, with startDate no later than endDate.' };
  }
  if (
    !Array.isArray(moduleIds) ||
    moduleIds.length === 0 ||
    moduleIds.some((id) => typeof id !== 'string' || !definitionsById.has(id)) ||
    new Set(moduleIds).size !== moduleIds.length
  ) {
    return { error: 'moduleIds must contain one or more distinct supported report module IDs.' };
  }
  if (!['summary', 'pdf', 'xlsx'].includes(format)) {
    return { error: 'format must be summary, pdf, or xlsx.' };
  }
  return { value: { startDate, endDate, moduleIds, format } };
}

async function loadReports(pool, { startDate, endDate, moduleIds }) {
  return Promise.all(moduleIds.map(async (moduleId) => {
    const definition = definitionsById.get(moduleId);
    const result = await pool.query(definition.query, [startDate, endDate]);
    return {
      moduleId,
      title: definition.title,
      columns: definition.columns,
      rows: result.rows,
    };
  }));
}

async function loadReportSummaries(pool, { startDate, endDate, moduleIds }) {
  return Promise.all(moduleIds.map(async (moduleId) => {
    const definition = definitionsById.get(moduleId);
    const result = await pool.query(
      `SELECT COUNT(*)::int AS record_count
       FROM (${definition.query}) AS report_rows`,
      [startDate, endDate],
    );
    if (!result.rows[0] || !Number.isInteger(result.rows[0].record_count)) {
      throw new Error(`Unable to count records for ${definition.title}.`);
    }
    return {
      moduleId,
      title: definition.title,
      recordCount: result.rows[0].record_count,
    };
  }));
}

function textValue(value) {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) return value.toISOString().replace('T', ' ').slice(0, 19);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function buildPdf(reports, { startDate, endDate }) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 34,
      bufferPages: true,
    });
    const chunks = [];
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);

    document.image(logoPath, 34, 30, { fit: [135, 52] });
    document.fillColor('#173C78').fontSize(21).text('GOCOFA Management Report', 185, 42);
    document.fillColor('#333333').fontSize(10)
      .text(`Period: ${startDate} to ${endDate}`, 185, 72)
      .text(`Generated: ${new Date().toISOString().slice(0, 10)}`, 185, 88);

    let summaryY = 130;
    document.fillColor('#173C78').fontSize(14).text('Report summary', 34, summaryY);
    summaryY += 24;
    document.fontSize(9).fillColor('#FFFFFF');
    document.rect(34, summaryY, 760, 22).fill('#173C78');
    document.fillColor('#FFFFFF').text('Module', 42, summaryY + 6, { width: 580 });
    document.text('Records', 680, summaryY + 6, { width: 105, align: 'right' });
    summaryY += 22;
    reports.forEach((report, index) => {
      document.rect(34, summaryY, 760, 21).fill(index % 2 ? '#F0F4FA' : '#FFFFFF');
      document.fillColor('#263238').text(report.title, 42, summaryY + 5, { width: 580 });
      document.text(String(report.rows.length), 680, summaryY + 5, { width: 105, align: 'right' });
      summaryY += 21;
    });

    const drawTableHeader = (report, top) => {
      const pageWidth = document.page.width - 68;
      const columnWidth = pageWidth / report.columns.length;
      document.rect(34, top, pageWidth, 24).fill('#173C78');
      document.fontSize(Math.min(8, 42 / report.columns.length)).fillColor('#FFFFFF');
      report.columns.forEach((column, index) => {
        document.text(column.label, 38 + (columnWidth * index), top + 7, {
          width: columnWidth - 8,
          height: 12,
          ellipsis: true,
        });
      });
      return top + 24;
    };

    reports.forEach((report) => {
      document.addPage({ size: 'A4', layout: 'landscape', margin: 34 });
      document.image(logoPath, 34, 24, { fit: [110, 42] });
      document.fillColor('#173C78').fontSize(16).text(report.title, 165, 34);
      document.fillColor('#333333').fontSize(9).text(`Period: ${startDate} to ${endDate}`, 165, 57);
      document.fillColor('#333333').fontSize(9).text(`Records: ${report.rows.length}`, 165, 71);

      let y = drawTableHeader(report, 95);
      report.rows.forEach((row, rowIndex) => {
        if (y + 22 > document.page.height - 34) {
          document.addPage({ size: 'A4', layout: 'landscape', margin: 34 });
          document.image(logoPath, 34, 24, { fit: [110, 42] });
          document.fillColor('#173C78').fontSize(14).text(report.title, 165, 34);
          y = drawTableHeader(report, 78);
        }
        const pageWidth = document.page.width - 68;
        const columnWidth = pageWidth / report.columns.length;
        document.rect(34, y, pageWidth, 22).fill(rowIndex % 2 ? '#F0F4FA' : '#FFFFFF');
        document.fillColor('#263238').fontSize(Math.min(7.5, 40 / report.columns.length));
        report.columns.forEach((column, index) => {
          document.text(textValue(row[column.key]), 38 + (columnWidth * index), y + 6, {
            width: columnWidth - 8,
            height: 11,
            ellipsis: true,
          });
        });
        y += 22;
      });
      if (report.rows.length === 0) {
        document.fillColor('#666666').fontSize(10).text('No records found for this period.', 38, y + 10);
      }
    });
    document.end();
  });
}

async function buildWorkbook(reports, { startDate, endDate }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GOCOFA';
  workbook.created = new Date();
  workbook.subject = 'Date-filtered module reports';
  const logoId = workbook.addImage({ filename: logoPath, extension: 'png' });

  const summary = workbook.addWorksheet('Summary');
  summary.addImage(logoId, { tl: { col: 0, row: 0 }, ext: { width: 150, height: 56 } });
  summary.mergeCells('C1:F1');
  summary.getCell('C1').value = 'GOCOFA MODULE REPORTS';
  summary.getCell('C1').font = { bold: true, size: 18, color: { argb: 'FF173C78' } };
  summary.getCell('C2').value = `Period: ${startDate} to ${endDate}`;
  summary.getCell('C3').value = `Generated: ${new Date().toISOString().slice(0, 10)}`;
  summary.getRow(5).values = ['Module', 'Records'];
  summary.getRow(5).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  summary.getRow(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF173C78' } };
  summary.columns = [{ width: 38 }, { width: 16 }];
  reports.forEach((report) => summary.addRow([report.title, report.rows.length]));
  summary.views = [{ state: 'frozen', ySplit: 5 }];

  reports.forEach((report, reportIndex) => {
    const sheetName = report.title.replace(/[\\/*?:[\]]/g, ' ').slice(0, 31) || `Report ${reportIndex + 1}`;
    const sheet = workbook.addWorksheet(sheetName);
    sheet.addImage(logoId, { tl: { col: 0, row: 0 }, ext: { width: 130, height: 48 } });
    sheet.mergeCells(1, 3, 1, Math.max(report.columns.length, 3));
    sheet.getCell('C1').value = report.title;
    sheet.getCell('C1').font = { bold: true, size: 16, color: { argb: 'FF173C78' } };
    sheet.getCell('C2').value = `Period: ${startDate} to ${endDate}`;
    sheet.getCell('C3').value = `Records: ${report.rows.length}`;
    const headerRow = 5;
    sheet.getRow(headerRow).values = report.columns.map((column) => column.label);
    sheet.getRow(headerRow).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(headerRow).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF173C78' },
    };
    sheet.columns = report.columns.map((column) => ({
      key: column.key,
      width: Math.min(32, Math.max(14, column.label.length + 2)),
    }));
    report.rows.forEach((row) => {
      sheet.addRow(report.columns.map((column) => row[column.key] ?? ''));
    });
    sheet.views = [{ state: 'frozen', ySplit: headerRow }];
    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow, column: report.columns.length },
    };
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber > headerRow && rowNumber % 2 === 0) {
        row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F4FA' } };
      }
    });
  });

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function createAdminReport(pool, input) {
  if (input.format === 'summary') {
    return {
      startDate: input.startDate,
      endDate: input.endDate,
      generatedAt: new Date().toISOString(),
      reports: await loadReportSummaries(pool, input),
    };
  }

  const reports = await loadReports(pool, input);
  const file = input.format === 'pdf'
    ? await buildPdf(reports, input)
    : await buildWorkbook(reports, input);
  return {
    file,
    contentType: input.format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: input.format === 'pdf' ? 'pdf' : 'xlsx',
  };
}
