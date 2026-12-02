import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildRepaymentSchedule,
  createLoanSchedulePdf,
  LoanWorkflowError,
  parseCreateLoanApplicationInput,
  splitPrincipalCents,
} from '../src/loan-service.js';

test('group loan principal splits equally down to cents', () => {
  assert.deepEqual(splitPrincipalCents(10001, 3), [3334, 3334, 3333]);
});

test('reducing-balance schedule fully repays principal with monthly interest', () => {
  const schedule = buildRepaymentSchedule(100000, 2.5, 12, '2026-01-31');
  const principalCents = schedule.reduce(
    (total, installment) => total + Math.round(Number(installment.principalDue) * 100),
    0,
  );

  assert.equal(schedule.length, 12);
  assert.equal(principalCents, 100000);
  assert.equal(schedule[0].interestDue, '25.00');
  assert.equal(schedule[0].dueDate, '2026-02-28');
  assert.equal(schedule[1].dueDate, '2026-03-31');
  assert.ok(schedule.every((installment) => Number(installment.totalDue) > 0));
});

test('zero-interest schedule adjusts its final payment for rounding', () => {
  const schedule = buildRepaymentSchedule(100, 0, 3, '2026-01-15');

  assert.deepEqual(
    schedule.map((installment) => installment.principalDue),
    ['0.33', '0.33', '0.34'],
  );
  assert.ok(schedule.every((installment) => installment.interestDue === '0.00'));
});

test('loan input enforces individual and group member counts and monthly rate bounds', () => {
  const farmerOne = '00000000-0000-4000-8000-000000000001';
  const farmerTwo = '00000000-0000-4000-8000-000000000002';
  const valid = {
    applicationType: 'group',
    members: [
      { farmerId: farmerOne, idType: 'national_id' },
      { farmerId: farmerTwo, idType: 'voter_id' },
    ],
    requestedAmount: '1000.00',
    monthlyInterestRate: '2.5',
    durationMonths: 12,
    guarantorName: '  Ada   Lovelace ',
    guarantorIdType: 'national_id',
  };

  assert.equal(parseCreateLoanApplicationInput(valid).guarantorName, 'Ada Lovelace');
  assert.throws(
    () => parseCreateLoanApplicationInput({ ...valid, members: valid.members.slice(0, 1) }),
    LoanWorkflowError,
  );
  assert.throws(
    () => parseCreateLoanApplicationInput({ ...valid, monthlyInterestRate: '101' }),
    LoanWorkflowError,
  );
});

test('repayment schedule rejects rates that cannot amortize at cent precision', () => {
  assert.throws(
    () => buildRepaymentSchedule(1, 100, 360, '2026-01-01'),
    /would not repay principal/,
  );
});

test('approved loan schedule PDF includes GOCOFA branding and a valid PDF document', async () => {
  const applicationId = '00000000-0000-4000-8000-000000000101';
  const farmerId = '00000000-0000-4000-8000-000000000102';
  const pool = {
    async query(sql) {
      if (sql.includes('SELECT * FROM loan_applications')) {
        return {
          rowCount: 1,
          rows: [{
            id: applicationId,
            application_type: 'individual',
            requested_amount: '1200.00',
            monthly_interest_rate: '2.5',
            duration_months: 12,
            status: 'approved',
            guarantor_name: 'Guarantor Name',
            guarantor_id_type: 'national_id',
            rejection_reason: null,
            created_by: null,
            approved_by: null,
            approved_at: new Date('2026-01-31T12:00:00.000Z'),
            created_at: new Date('2026-01-31T12:00:00.000Z'),
            updated_at: new Date('2026-01-31T12:00:00.000Z'),
          }],
        };
      }
      if (sql.includes('FROM loan_application_members AS members')) {
        return {
          rowCount: 1,
          rows: [{
            farmer_id: farmerId,
            full_name: 'Ama Kallon',
            phone_number: '+23276123456',
            id_type: 'national_id',
            principal_amount: '1200.00',
          }],
        };
      }
      if (sql.includes('FROM loan_application_documents')) {
        return { rowCount: 0, rows: [] };
      }
      if (sql.includes('FROM loan_repayment_schedules')) {
        const rows = Array.from({ length: 12 }, (_, index) => ({
          id: `00000000-0000-4000-8000-${String(index + 110).padStart(12, '0')}`,
          farmer_id: farmerId,
          installment_number: index + 1,
          due_date: `2026-${String(index + 1).padStart(2, '0')}-01`,
          principal_due: '100.00',
          interest_due: '10.00',
          total_due: '110.00',
          paid_at: null,
          paid_by: null,
          payment_reference: null,
        }));
        return {
          rowCount: rows.length,
          rows,
        };
      }
      throw new Error('Unexpected query in loan PDF test database.');
    },
  };

  const pdf = await createLoanSchedulePdf(pool, applicationId);
  assert.equal(pdf.subarray(0, 4).toString('ascii'), '%PDF');
  assert.ok(pdf.includes(Buffer.from('/Subtype /Image')));
  const pageCount = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
  assert.ok(pageCount > 1, 'long schedules should continue on additional pages');
});
