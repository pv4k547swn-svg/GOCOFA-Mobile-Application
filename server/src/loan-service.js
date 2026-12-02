import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const loanLogoPath = fileURLToPath(new URL('./assets/GOCOFA.png', import.meta.url));
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idTypes = new Set(['national_id', 'voter_id']);
const applicationTypes = new Set(['individual', 'group']);
const documentTypes = new Set([
  'farmer_id',
  'farmer_signature',
  'guarantor_id',
  'guarantor_signature',
]);

export class LoanWorkflowError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseId(value, label) {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    throw new LoanWorkflowError(`${label} must be a valid UUID.`);
  }
  return value;
}

function parseIdType(value, label) {
  if (!idTypes.has(value)) {
    throw new LoanWorkflowError(`${label} must be national_id or voter_id.`);
  }
  return value;
}

function parseMoney(value, label) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d{1,12}(?:\.\d{1,2})?$/.test(String(value).trim())
  ) {
    throw new LoanWorkflowError(`${label} must be a positive amount with up to 2 decimal places.`);
  }
  const cents = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99_999_999_999_999) {
    throw new LoanWorkflowError(`${label} is outside the supported range.`);
  }
  return cents;
}

function parseMonthlyRate(value) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    !/^\d{1,3}(?:\.\d{1,4})?$/.test(String(value).trim())
  ) {
    throw new LoanWorkflowError('Monthly interest rate must be between 0 and 100 percent.');
  }
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new LoanWorkflowError('Monthly interest rate must be between 0 and 100 percent.');
  }
  return rate;
}

export function parseCreateLoanApplicationInput(value) {
  if (!isRecord(value)) {
    throw new LoanWorkflowError('Request body must be a JSON object.');
  }
  if (!applicationTypes.has(value.applicationType)) {
    throw new LoanWorkflowError('Application type must be individual or group.');
  }
  if (!Array.isArray(value.members)) {
    throw new LoanWorkflowError('Select the farmer or farmers applying for this loan.');
  }
  const members = value.members.map((member, index) => {
    if (!isRecord(member)) {
      throw new LoanWorkflowError(`Farmer ${index + 1} is invalid.`);
    }
    return {
      farmerId: parseId(member.farmerId, `Farmer ${index + 1}`),
      idType: parseIdType(member.idType, `Farmer ${index + 1} ID type`),
    };
  });
  if (
    members.length === 0 ||
    members.length > 20 ||
    new Set(members.map((member) => member.farmerId)).size !== members.length
  ) {
    throw new LoanWorkflowError('Select between 1 and 20 unique farmers.');
  }
  if (value.applicationType === 'individual' && members.length !== 1) {
    throw new LoanWorkflowError('An individual loan must have exactly one farmer.');
  }
  if (value.applicationType === 'group' && members.length < 2) {
    throw new LoanWorkflowError('A group loan must have at least two farmers.');
  }

  const requestedAmountCents = parseMoney(value.requestedAmount, 'Loan amount');
  const monthlyInterestRate = parseMonthlyRate(value.monthlyInterestRate);
  const durationMonths = Number(value.durationMonths);
  if (
    !Number.isSafeInteger(durationMonths) ||
    durationMonths < 1 ||
    durationMonths > 360
  ) {
    throw new LoanWorkflowError('Duration must be between 1 and 360 months.');
  }
  const principalShares = splitPrincipalCents(requestedAmountCents, members.length);
  if (principalShares.some((share) => share < durationMonths)) {
    throw new LoanWorkflowError(
      'Each farmer’s share must cover at least one cent of principal for every month.',
    );
  }
  if (members.length > requestedAmountCents) {
    throw new LoanWorkflowError('The loan amount must provide at least one cent per farmer.');
  }

  const guarantorName = typeof value.guarantorName === 'string'
    ? value.guarantorName.trim().replace(/\s+/g, ' ')
    : '';
  if (guarantorName.length < 1 || guarantorName.length > 120) {
    throw new LoanWorkflowError('Guarantor name must be between 1 and 120 characters.');
  }

  return {
    applicationType: value.applicationType,
    members,
    requestedAmountCents,
    monthlyInterestRate,
    durationMonths,
    guarantorName,
    guarantorIdType: parseIdType(value.guarantorIdType, 'Guarantor ID type'),
  };
}

function addMonthsClamped(dateValue, months) {
  const [year, month, day] = dateValue.split('-').map(Number);
  const firstOfTargetMonth = new Date(Date.UTC(year, month - 1 + months, 1));
  const targetYear = firstOfTargetMonth.getUTCFullYear();
  const targetMonth = firstOfTargetMonth.getUTCMonth();
  const finalDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, finalDay)))
    .toISOString()
    .slice(0, 10);
}

export function splitPrincipalCents(totalCents, memberCount) {
  if (
    !Number.isSafeInteger(totalCents) ||
    totalCents < 1 ||
    !Number.isSafeInteger(memberCount) ||
    memberCount < 1 ||
    memberCount > totalCents
  ) {
    throw new LoanWorkflowError('The loan amount cannot be divided among the selected farmers.');
  }
  const baseCents = Math.floor(totalCents / memberCount);
  const remainderCents = totalCents % memberCount;
  return Array.from({ length: memberCount }, (_, index) =>
    baseCents + (index < remainderCents ? 1 : 0),
  );
}

export function buildRepaymentSchedule(
  principalCents,
  monthlyInterestRatePercent,
  durationMonths,
  approvalDate,
) {
  if (!Number.isSafeInteger(principalCents) || principalCents < 1) {
    throw new LoanWorkflowError('Loan principal must be a positive amount.');
  }
  if (!Number.isSafeInteger(durationMonths) || durationMonths < 1 || durationMonths > 360) {
    throw new LoanWorkflowError('Duration must be between 1 and 360 months.');
  }
  const monthlyRate = monthlyInterestRatePercent / 100;
  const regularPaymentCents = monthlyRate === 0
    ? Math.round(principalCents / durationMonths)
    : Math.round(
      principalCents * monthlyRate / (1 - (1 + monthlyRate) ** -durationMonths),
    );
  let balanceCents = principalCents;
  const installments = [];

  for (let month = 1; month <= durationMonths; month += 1) {
    const interestCents = Math.round(balanceCents * monthlyRate);
    const principalDueCents = month === durationMonths
      ? balanceCents
      : Math.min(
        balanceCents - (durationMonths - month),
        regularPaymentCents - interestCents,
      );
    if (principalDueCents < 1) {
      throw new LoanWorkflowError(
        'This monthly rate and duration would not repay principal. Use a lower rate or shorter duration.',
      );
    }
    balanceCents -= principalDueCents;
    installments.push({
      installmentNumber: month,
      dueDate: addMonthsClamped(approvalDate, month),
      principalDue: (principalDueCents / 100).toFixed(2),
      interestDue: (interestCents / 100).toFixed(2),
      totalDue: ((principalDueCents + interestCents) / 100).toFixed(2),
    });
  }
  if (balanceCents !== 0) {
    throw new LoanWorkflowError('The repayment schedule did not fully repay the loan.');
  }
  return installments;
}

function mapDocument(row) {
  return {
    id: row.id,
    farmerId: row.farmer_id,
    documentType: row.document_type,
    fileName: row.file_name,
    contentType: row.content_type,
    fileSize: Number(row.file_size),
    uploadedAt: row.created_at,
  };
}

function mapMember(row) {
  return {
    farmerId: row.farmer_id,
    fullName: row.full_name,
    phoneNumber: row.phone_number,
    idType: row.id_type,
    principalAmount: row.principal_amount === null
      ? null
      : Number(row.principal_amount),
  };
}

function mapSchedule(row) {
  return {
    id: row.id,
    farmerId: row.farmer_id,
    installmentNumber: Number(row.installment_number),
    dueDate: row.due_date,
    principalDue: Number(row.principal_due),
    interestDue: Number(row.interest_due),
    totalDue: Number(row.total_due),
    paidAt: row.paid_at,
    paidBy: row.paid_by,
    paymentReference: row.payment_reference,
  };
}

function mapApplication(row, members = [], documents = [], schedule = []) {
  return {
    id: row.id,
    applicationType: row.application_type,
    requestedAmount: Number(row.requested_amount),
    monthlyInterestRate: Number(row.monthly_interest_rate),
    durationMonths: Number(row.duration_months),
    status: row.status,
    guarantorName: row.guarantor_name,
    guarantorIdType: row.guarantor_id_type,
    rejectionReason: row.rejection_reason,
    createdAt: row.created_at,
    createdBy: row.created_by,
    approvedAt: row.approved_at,
    members,
    documents,
    schedule,
  };
}

export async function listLoanApplications(pool) {
  const result = await pool.query(
    `SELECT applications.*,
            (SELECT COUNT(*)::int
             FROM loan_application_members AS members
             WHERE members.application_id = applications.id) AS member_count,
            (SELECT ARRAY_AGG(farmers.full_name ORDER BY farmers.full_name)
             FROM loan_application_members AS members
             JOIN farmers ON farmers.id = members.farmer_id
             WHERE members.application_id = applications.id) AS member_names,
            (SELECT COUNT(*)::int
             FROM loan_repayment_schedules AS schedules
             WHERE schedules.application_id = applications.id
               AND schedules.paid_at IS NULL) AS unpaid_installments
     FROM loan_applications AS applications
     ORDER BY applications.created_at DESC
     LIMIT 200`,
  );
  return result.rows.map((row) => ({
    ...mapApplication(row),
    memberCount: Number(row.member_count),
    memberNames: row.member_names ?? [],
    unpaidInstallments: Number(row.unpaid_installments),
  }));
}

export async function getLoanApplication(pool, applicationId) {
  const applicationResult = await pool.query(
    'SELECT * FROM loan_applications WHERE id = $1',
    [applicationId],
  );
  if (applicationResult.rowCount === 0) {
    throw new LoanWorkflowError('Loan application not found.', 404);
  }

  const [membersResult, documentsResult, scheduleResult] = await Promise.all([
    pool.query(
      `SELECT members.farmer_id, farmers.full_name, farmers.phone_number,
              members.id_type, members.principal_amount
       FROM loan_application_members AS members
       JOIN farmers ON farmers.id = members.farmer_id
       WHERE members.application_id = $1
       ORDER BY farmers.full_name`,
      [applicationId],
    ),
    pool.query(
      `SELECT id, farmer_id, document_type, file_name, content_type, file_size, created_at
       FROM loan_application_documents
       WHERE application_id = $1
       ORDER BY created_at, document_type`,
      [applicationId],
    ),
    pool.query(
      `SELECT id, farmer_id, installment_number, due_date, principal_due,
              interest_due, total_due, paid_at, paid_by, payment_reference
       FROM loan_repayment_schedules
       WHERE application_id = $1
       ORDER BY farmer_id, installment_number`,
      [applicationId],
    ),
  ]);
  return mapApplication(
    applicationResult.rows[0],
    membersResult.rows.map(mapMember),
    documentsResult.rows.map(mapDocument),
    scheduleResult.rows.map(mapSchedule),
  );
}

export async function createLoanApplication(pool, userId, input) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const farmerResult = await client.query(
      'SELECT id FROM farmers WHERE id = ANY($1::uuid[])',
      [input.members.map((member) => member.farmerId)],
    );
    if (farmerResult.rowCount !== input.members.length) {
      throw new LoanWorkflowError('One or more selected farmers no longer exist.', 404);
    }

    const applicationResult = await client.query(
      `INSERT INTO loan_applications (
         application_type, requested_amount, monthly_interest_rate, duration_months,
         guarantor_name, guarantor_id_type, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        input.applicationType,
        (input.requestedAmountCents / 100).toFixed(2),
        input.monthlyInterestRate,
        input.durationMonths,
        input.guarantorName,
        input.guarantorIdType,
        userId,
      ],
    );
    const application = applicationResult.rows[0];
    for (const member of input.members) {
      await client.query(
        `INSERT INTO loan_application_members (application_id, farmer_id, id_type)
         VALUES ($1, $2, $3)`,
        [application.id, member.farmerId, member.idType],
      );
    }
    await client.query('COMMIT');
    return mapApplication(application);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function uploadLoanDocument(pool, userId, applicationId, file) {
  if (!documentTypes.has(file.documentType)) {
    throw new LoanWorkflowError('Document type is invalid.');
  }
  if (
    ['farmer_id', 'farmer_signature'].includes(file.documentType) &&
    !uuidPattern.test(file.farmerId ?? '')
  ) {
    throw new LoanWorkflowError('A valid farmer is required for this document.');
  }
  if (
    ['guarantor_id', 'guarantor_signature'].includes(file.documentType) &&
    file.farmerId
  ) {
    throw new LoanWorkflowError('Guarantor documents must not include a farmer ID.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const applicationResult = await client.query(
      'SELECT status FROM loan_applications WHERE id = $1 FOR UPDATE',
      [applicationId],
    );
    if (applicationResult.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    if (applicationResult.rows[0].status !== 'draft') {
      throw new LoanWorkflowError('Documents can only be changed on a draft application.', 409);
    }
    if (file.farmerId) {
      const memberResult = await client.query(
        `SELECT 1 FROM loan_application_members
         WHERE application_id = $1 AND farmer_id = $2`,
        [applicationId, file.farmerId],
      );
      if (memberResult.rowCount === 0) {
        throw new LoanWorkflowError('The farmer is not a member of this application.', 400);
      }
    }
    await client.query(
      `DELETE FROM loan_application_documents
       WHERE application_id = $1
         AND document_type = $2
         AND farmer_id IS NOT DISTINCT FROM $3::uuid`,
      [applicationId, file.documentType, file.farmerId ?? null],
    );
    const result = await client.query(
      `INSERT INTO loan_application_documents (
         application_id, farmer_id, document_type, file_name,
         content_type, file_size, file_data, uploaded_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, farmer_id, document_type, file_name, content_type,
                 file_size, created_at`,
      [
        applicationId,
        file.farmerId ?? null,
        file.documentType,
        file.fileName,
        file.contentType,
        file.fileData.length,
        file.fileData,
        userId,
      ],
    );
    await client.query('COMMIT');
    return mapDocument(result.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function assertApplicationDocumentsComplete(client, applicationId) {
  const result = await client.query(
    `SELECT members.farmer_id,
            BOOL_OR(documents.document_type = 'farmer_id') AS has_id,
            BOOL_OR(documents.document_type = 'farmer_signature') AS has_signature
     FROM loan_application_members AS members
     LEFT JOIN loan_application_documents AS documents
       ON documents.application_id = members.application_id
      AND documents.farmer_id = members.farmer_id
     WHERE members.application_id = $1
     GROUP BY members.farmer_id`,
    [applicationId],
  );
  if (
    result.rows.length === 0 ||
    result.rows.some((row) => !row.has_id || !row.has_signature)
  ) {
    throw new LoanWorkflowError('Upload an ID and signature for every farmer before submitting.');
  }
  const guarantorResult = await client.query(
    `SELECT COUNT(DISTINCT document_type)::int AS count
     FROM loan_application_documents
     WHERE application_id = $1 AND farmer_id IS NULL
       AND document_type IN ('guarantor_id', 'guarantor_signature')`,
    [applicationId],
  );
  if (Number(guarantorResult.rows[0].count) !== 2) {
    throw new LoanWorkflowError('Upload the guarantor ID and signature before submitting.');
  }
}

export async function submitLoanApplication(pool, applicationId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const applicationResult = await client.query(
      'SELECT status FROM loan_applications WHERE id = $1 FOR UPDATE',
      [applicationId],
    );
    if (applicationResult.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    if (applicationResult.rows[0].status !== 'draft') {
      throw new LoanWorkflowError('Only draft applications can be submitted.', 409);
    }
    await assertApplicationDocumentsComplete(client, applicationId);
    await client.query(
      `UPDATE loan_applications
       SET status = 'pending_approval', updated_at = NOW()
       WHERE id = $1`,
      [applicationId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function approveLoanApplication(pool, applicationId, approverId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const applicationResult = await client.query(
      'SELECT * FROM loan_applications WHERE id = $1 FOR UPDATE',
      [applicationId],
    );
    if (applicationResult.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    const application = applicationResult.rows[0];
    if (application.status !== 'pending_approval') {
      throw new LoanWorkflowError('Only applications awaiting approval can be approved.', 409);
    }
    await assertApplicationDocumentsComplete(client, applicationId);

    const membersResult = await client.query(
      `SELECT farmer_id FROM loan_application_members
       WHERE application_id = $1
       ORDER BY farmer_id
       FOR UPDATE`,
      [applicationId],
    );
    const totalCents = Math.round(Number(application.requested_amount) * 100);
    const shares = splitPrincipalCents(totalCents, membersResult.rowCount);
    const principalUpdates = [];
    const scheduleRows = [];
    const currentDateResult = await client.query('SELECT CURRENT_DATE::text AS today');
    for (const [index, member] of membersResult.rows.entries()) {
      const shareCents = shares[index];
      principalUpdates.push({
        farmer_id: member.farmer_id,
        principal_amount: (shareCents / 100).toFixed(2),
      });
      const installments = buildRepaymentSchedule(
        shareCents,
        Number(application.monthly_interest_rate),
        Number(application.duration_months),
        currentDateResult.rows[0].today,
      );
      for (const installment of installments) {
        scheduleRows.push({
          farmer_id: member.farmer_id,
          installment_number: installment.installmentNumber,
          due_date: installment.dueDate,
          principal_due: installment.principalDue,
          interest_due: installment.interestDue,
          total_due: installment.totalDue,
        });
      }
    }
    await client.query(
      `UPDATE loan_application_members AS members
       SET principal_amount = input.principal_amount
       FROM jsonb_to_recordset($2::jsonb)
         AS input(farmer_id UUID, principal_amount NUMERIC)
       WHERE members.application_id = $1
         AND members.farmer_id = input.farmer_id`,
      [applicationId, JSON.stringify(principalUpdates)],
    );
    await client.query(
      `INSERT INTO loan_repayment_schedules (
         application_id, farmer_id, installment_number, due_date,
         principal_due, interest_due, total_due
       )
       SELECT $1, input.farmer_id, input.installment_number, input.due_date,
              input.principal_due, input.interest_due, input.total_due
       FROM jsonb_to_recordset($2::jsonb) AS input(
         farmer_id UUID,
         installment_number SMALLINT,
         due_date DATE,
         principal_due NUMERIC,
         interest_due NUMERIC,
         total_due NUMERIC
       )`,
      [applicationId, JSON.stringify(scheduleRows)],
    );
    await client.query(
      `UPDATE loan_applications
       SET status = 'approved', approved_by = $2,
           approved_at = NOW(), rejection_reason = NULL, updated_at = NOW()
       WHERE id = $1`,
      [applicationId, approverId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function rejectLoanApplication(pool, applicationId, reviewerId, reason) {
  const normalizedReason = typeof reason === 'string'
    ? reason.trim().replace(/\s+/g, ' ')
    : '';
  if (normalizedReason.length < 1 || normalizedReason.length > 500) {
    throw new LoanWorkflowError('Provide a rejection reason between 1 and 500 characters.');
  }
  const result = await pool.query(
    `UPDATE loan_applications
     SET status = 'rejected', rejection_reason = $3,
         rejected_by = $2, rejected_at = NOW(), updated_at = NOW()
     WHERE id = $1 AND status = 'pending_approval'
     RETURNING id`,
    [applicationId, reviewerId, normalizedReason],
  );
  if (result.rowCount === 0) {
    const exists = await pool.query('SELECT status FROM loan_applications WHERE id = $1', [
      applicationId,
    ]);
    if (exists.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    throw new LoanWorkflowError('Only applications awaiting approval can be rejected.', 409);
  }
}

export async function markLoanInstallmentPaid(
  pool,
  applicationId,
  installmentId,
  userId,
  paymentReference,
) {
  const reference = typeof paymentReference === 'string'
    ? paymentReference.trim()
    : '';
  if (reference.length > 120) {
    throw new LoanWorkflowError('Payment reference cannot exceed 120 characters.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const applicationResult = await client.query(
      'SELECT status FROM loan_applications WHERE id = $1 FOR UPDATE',
      [applicationId],
    );
    if (applicationResult.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    if (applicationResult.rows[0].status !== 'approved') {
      throw new LoanWorkflowError('Only active approved loans accept payments.', 409);
    }
    const installmentResult = await client.query(
      `SELECT id, farmer_id, installment_number, paid_at
       FROM loan_repayment_schedules
       WHERE id = $1 AND application_id = $2
       FOR UPDATE`,
      [installmentId, applicationId],
    );
    if (installmentResult.rowCount === 0) {
      throw new LoanWorkflowError('Repayment installment not found.', 404);
    }
    const installment = installmentResult.rows[0];
    if (installment.paid_at) {
      throw new LoanWorkflowError('This installment has already been paid.', 409);
    }
    const earlierUnpaid = await client.query(
      `SELECT 1
       FROM loan_repayment_schedules
       WHERE application_id = $1 AND farmer_id = $2
         AND installment_number < $3 AND paid_at IS NULL
       LIMIT 1`,
      [applicationId, installment.farmer_id, installment.installment_number],
    );
    if (earlierUnpaid.rowCount > 0) {
      throw new LoanWorkflowError('Pay the previous installment for this farmer first.', 409);
    }
    await client.query(
      `UPDATE loan_repayment_schedules
       SET paid_at = NOW(), paid_by = $2, payment_reference = NULLIF($3, '')
       WHERE id = $1`,
      [installmentId, userId, reference],
    );
    await client.query(
      `UPDATE loan_applications
       SET status = 'completed', updated_at = NOW()
       WHERE id = $1
         AND NOT EXISTS (
           SELECT 1 FROM loan_repayment_schedules
           WHERE application_id = $1 AND paid_at IS NULL
         )`,
      [applicationId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteLoanDraft(pool, applicationId) {
  const result = await pool.query(
    `DELETE FROM loan_applications
     WHERE id = $1 AND status = 'draft'
     RETURNING id`,
    [applicationId],
  );
  if (result.rowCount === 0) {
    const exists = await pool.query('SELECT id FROM loan_applications WHERE id = $1', [
      applicationId,
    ]);
    if (exists.rowCount === 0) {
      throw new LoanWorkflowError('Loan application not found.', 404);
    }
    throw new LoanWorkflowError('Only draft applications can be deleted.', 409);
  }
}

export async function getLoanDocument(pool, documentId) {
  const result = await pool.query(
    `SELECT id, file_name, content_type, file_data
     FROM loan_application_documents
     WHERE id = $1`,
    [documentId],
  );
  if (result.rowCount === 0) {
    throw new LoanWorkflowError('Loan document not found.', 404);
  }
  return result.rows[0];
}

export async function createLoanSchedulePdf(pool, applicationId) {
  const application = await getLoanApplication(pool, applicationId);
  if (!['approved', 'completed'].includes(application.status)) {
    throw new LoanWorkflowError('A repayment PDF is available only after loan approval.', 409);
  }
  const document = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 34 });
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });

  const colors = {
    blue: '#123C91',
    dark: '#17243A',
    muted: '#68758A',
    border: '#D9E1ED',
    pale: '#F3F6FB',
    paleBlue: '#EAF0FC',
    green: '#087443',
    amber: '#9A5D00',
    white: '#FFFFFF',
  };
  const margin = 34;
  const contentWidth = document.page.width - margin * 2;
  const tableWidth = 660;
  const tableX = (document.page.width - tableWidth) / 2;
  const rowHeight = 23;
  const columns = [
    { label: 'Month', width: 55, align: 'center' },
    { label: 'Due date', width: 95, align: 'left' },
    { label: 'Principal', width: 115, align: 'right' },
    { label: 'Interest', width: 115, align: 'right' },
    { label: 'Payment', width: 130, align: 'right' },
    { label: 'Status', width: 150, align: 'center' },
  ];
  const scheduledTotal = application.schedule.reduce(
    (total, installment) => total + installment.totalDue,
    0,
  );
  const generatedDate = new Date().toISOString().slice(0, 10);
  let pageNumber = 1;
  let y = 0;
  const dateOnly = (value) => (
    value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)
  );

  document.info.Title = 'GOCOFA Farmer Loan Repayment Schedule';
  document.info.Author = 'GOCOFA';
  document.info.Subject = `Repayment schedule for application ${application.id}`;

  function drawPageHeader(firstPage) {
    const titleX = firstPage ? margin + 142 : margin + 104;
    if (firstPage) {
      document.image(loanLogoPath, margin, 22, { fit: [126, 48] });
    } else {
      document.fillColor(colors.blue).font('Helvetica-Bold').fontSize(18)
        .text('GOCOFA', margin, 31, { width: 92 });
    }
    document.fillColor(colors.blue).font('Helvetica-Bold').fontSize(17)
      .text('LOAN REPAYMENT SCHEDULE', titleX, 28, {
        width: document.page.width - titleX - margin,
      });
    document.fillColor(colors.muted).font('Helvetica').fontSize(8)
      .text(
        `Application ${application.id}  |  ${application.applicationType.toUpperCase()} LOAN  |  Generated ${generatedDate}`,
        titleX,
        54,
        { width: document.page.width - titleX - margin },
      );
    document.moveTo(margin, 82)
      .lineTo(document.page.width - margin, 82)
      .lineWidth(1)
      .strokeColor(colors.border)
      .stroke();
    return 94;
  }

  function drawSummaryRow(top, items) {
    const gap = 8;
    const cardWidth = (contentWidth - gap * 2) / 3;
    items.forEach((item, index) => {
      const left = margin + index * (cardWidth + gap);
      document.roundedRect(left, top, cardWidth, 42, 7)
        .fillAndStroke(colors.pale, colors.border);
      document.fillColor(colors.muted).font('Helvetica-Bold').fontSize(7)
        .text(item.label.toUpperCase(), left + 10, top + 8, {
          width: cardWidth - 20,
          height: 9,
          ellipsis: true,
        });
      document.fillColor(colors.dark).font('Helvetica-Bold').fontSize(10)
        .text(item.value, left + 10, top + 21, {
          width: cardWidth - 20,
          height: 13,
          ellipsis: true,
        });
    });
    return top + 48;
  }

  function drawMemberHeading(member, continuation = false) {
    const memberSchedule = application.schedule.filter(
      (installment) => installment.farmerId === member.farmerId,
    );
    const principalShare = member.principalAmount ?? memberSchedule.reduce(
      (total, installment) => total + installment.principalDue,
      0,
    );
    document.fillColor(colors.blue).font('Helvetica-Bold').fontSize(10)
      .text(`${member.fullName}${continuation ? ' (continued)' : ''}`, tableX, y, {
        width: 390,
        height: 13,
        ellipsis: true,
      });
    document.fillColor(colors.muted).font('Helvetica').fontSize(8)
      .text(
        `Principal share: Le ${principalShare.toFixed(2)}  |  ${memberSchedule.length} installments`,
        tableX + 390,
        y + 1,
        { width: tableWidth - 390, align: 'right', height: 11, ellipsis: true },
      );
    y += 20;
  }

  function drawTableHeader() {
    document.rect(tableX, y, tableWidth, 24).fill(colors.blue);
    let left = tableX;
    document.font('Helvetica-Bold').fontSize(8).fillColor(colors.white);
    for (const column of columns) {
      document.text(column.label, left + 6, y + 8, {
        width: column.width - 12,
        height: 10,
        align: column.align,
        ellipsis: true,
      });
      left += column.width;
    }
    y += 24;
  }

  function drawTableRow(values, index, statusColor = colors.dark, isTotal = false) {
    document.rect(tableX, y, tableWidth, rowHeight)
      .fillAndStroke(
        isTotal ? colors.paleBlue : index % 2 === 0 ? colors.white : colors.pale,
        colors.border,
      );
    let left = tableX;
    for (const [columnIndex, column] of columns.entries()) {
      if (columnIndex > 0) {
        document.moveTo(left, y)
          .lineTo(left, y + rowHeight)
          .lineWidth(0.35)
          .strokeColor(colors.border)
          .stroke();
      }
      document.fillColor(columnIndex === columns.length - 1 ? statusColor : colors.dark)
        .font(
          isTotal || columnIndex === columns.length - 1
            ? 'Helvetica-Bold'
            : 'Helvetica',
        )
        .fontSize(8)
        .text(values[columnIndex], left + 6, y + 7, {
          width: column.width - 12,
          height: 10,
          align: column.align,
          ellipsis: true,
        });
      left += column.width;
    }
    y += rowHeight;
  }

  function drawMemberTotals(memberSchedule) {
    const principal = memberSchedule.reduce((total, item) => total + item.principalDue, 0);
    const interest = memberSchedule.reduce((total, item) => total + item.interestDue, 0);
    const total = memberSchedule.reduce((sum, item) => sum + item.totalDue, 0);
    const paidCount = memberSchedule.filter((item) => item.paidAt).length;
    drawTableRow([
      'TOTAL',
      '',
      `Le ${principal.toFixed(2)}`,
      `Le ${interest.toFixed(2)}`,
      `Le ${total.toFixed(2)}`,
      `${paidCount} of ${memberSchedule.length} paid`,
    ], 0, colors.blue, true);
  }

  function drawFooter() {
    const footerLineY = document.page.height - margin - 17;
    const footerTextY = document.page.height - margin - 11;
    document.moveTo(margin, footerLineY)
      .lineTo(document.page.width - margin, footerLineY)
      .lineWidth(0.7)
      .strokeColor(colors.border)
      .stroke();
    document.fillColor(colors.muted).font('Helvetica').fontSize(7)
      .text('GOCOFA | Farmer Loan Management', margin, footerTextY, {
        width: contentWidth - 90,
        height: 9,
      })
      .text(`Page ${pageNumber}`, document.page.width - margin - 70, footerTextY, {
        width: 70,
        height: 9,
        align: 'right',
      });
  }

  function startContinuationPage(member) {
    drawFooter();
    document.addPage({ size: 'A4', layout: 'landscape', margin });
    pageNumber += 1;
    y = drawPageHeader(false) + 8;
    drawMemberHeading(member, true);
    drawTableHeader();
  }

  y = drawPageHeader(true) + 8;
  y = drawSummaryRow(y, [
    { label: 'Application reference', value: application.id },
    {
      label: 'Loan type and status',
      value: `${application.applicationType} - ${application.status}`,
    },
    { label: 'Principal amount', value: `Le ${application.requestedAmount.toFixed(2)}` },
  ]);
  y = drawSummaryRow(y, [
    { label: 'Monthly interest rate', value: `${application.monthlyInterestRate}%` },
    { label: 'Repayment term', value: `${application.durationMonths} months` },
    { label: 'Scheduled repayment total', value: `Le ${scheduledTotal.toFixed(2)}` },
  ]) + 4;
  document.roundedRect(margin, y, contentWidth, 27, 7).fill(colors.paleBlue);
  document.fillColor(colors.blue).font('Helvetica-Bold').fontSize(8)
    .text('Interest method: reducing balance, calculated monthly', margin + 11, y + 9, {
      width: contentWidth - 22,
      height: 10,
    });
  y += 38;

  for (const member of application.members) {
    const memberSchedule = application.schedule.filter(
      (installment) => installment.farmerId === member.farmerId,
    );
    const firstBlockHeight = 20 + 24 + rowHeight + rowHeight;
    if (y + firstBlockHeight > document.page.height - margin - 28) {
      drawFooter();
      document.addPage({ size: 'A4', layout: 'landscape', margin });
      pageNumber += 1;
      y = drawPageHeader(false) + 8;
    }
    drawMemberHeading(member);
    drawTableHeader();
    memberSchedule.forEach((installment, index) => {
      if (y + rowHeight + rowHeight > document.page.height - margin - 28) {
        startContinuationPage(member);
      }
      drawTableRow([
        String(installment.installmentNumber),
        dateOnly(installment.dueDate),
        `Le ${installment.principalDue.toFixed(2)}`,
        `Le ${installment.interestDue.toFixed(2)}`,
        `Le ${installment.totalDue.toFixed(2)}`,
        installment.paidAt ? `Paid ${dateOnly(installment.paidAt)}` : 'Pending',
      ], index, installment.paidAt ? colors.green : colors.amber);
    });
    if (y + rowHeight > document.page.height - margin - 28) {
      startContinuationPage(member);
    }
    drawMemberTotals(memberSchedule);
    y += 12;
  }

  drawFooter();
  document.end();
  return result;
}
