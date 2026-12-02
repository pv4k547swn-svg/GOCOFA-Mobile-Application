CREATE TABLE loan_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_type VARCHAR(12) NOT NULL
    CHECK (application_type IN ('individual', 'group')),
  requested_amount NUMERIC(14, 2) NOT NULL CHECK (requested_amount > 0),
  monthly_interest_rate NUMERIC(8, 4) NOT NULL
    CHECK (monthly_interest_rate >= 0 AND monthly_interest_rate <= 100),
  duration_months SMALLINT NOT NULL CHECK (duration_months BETWEEN 1 AND 360),
  status VARCHAR(24) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending_approval', 'approved', 'rejected', 'completed')),
  guarantor_name VARCHAR(120) NOT NULL,
  guarantor_id_type VARCHAR(16) NOT NULL
    CHECK (guarantor_id_type IN ('national_id', 'voter_id')),
  rejection_reason VARCHAR(500),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES users(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX loan_applications_status_created_idx
  ON loan_applications (status, created_at DESC);

CREATE TABLE loan_application_members (
  application_id UUID NOT NULL REFERENCES loan_applications(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  id_type VARCHAR(16) NOT NULL CHECK (id_type IN ('national_id', 'voter_id')),
  principal_amount NUMERIC(14, 2),
  PRIMARY KEY (application_id, farmer_id),
  CHECK (principal_amount IS NULL OR principal_amount > 0)
);

CREATE TABLE loan_application_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES loan_applications(id) ON DELETE CASCADE,
  farmer_id UUID REFERENCES farmers(id) ON DELETE RESTRICT,
  document_type VARCHAR(24) NOT NULL
    CHECK (document_type IN (
      'farmer_id',
      'farmer_signature',
      'guarantor_id',
      'guarantor_signature'
    )),
  file_name VARCHAR(160) NOT NULL,
  content_type VARCHAR(40) NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size BETWEEN 1 AND 5242880),
  file_data BYTEA NOT NULL,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (document_type IN ('farmer_id', 'farmer_signature') AND farmer_id IS NOT NULL)
    OR (document_type IN ('guarantor_id', 'guarantor_signature') AND farmer_id IS NULL)
  ),
  CHECK (
    document_type NOT IN ('farmer_signature', 'guarantor_signature')
    OR content_type IN ('image/jpeg', 'image/png', 'image/svg+xml')
  ),
  CHECK (
    document_type NOT IN ('farmer_id', 'guarantor_id')
    OR content_type IN ('image/jpeg', 'image/png', 'application/pdf')
  )
);

CREATE UNIQUE INDEX loan_documents_member_type_unique
  ON loan_application_documents (application_id, farmer_id, document_type)
  WHERE farmer_id IS NOT NULL;
CREATE UNIQUE INDEX loan_documents_guarantor_type_unique
  ON loan_application_documents (application_id, document_type)
  WHERE farmer_id IS NULL;
CREATE INDEX loan_documents_application_idx
  ON loan_application_documents (application_id, created_at);

CREATE TABLE loan_repayment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES loan_applications(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL REFERENCES farmers(id) ON DELETE RESTRICT,
  installment_number SMALLINT NOT NULL CHECK (installment_number BETWEEN 1 AND 360),
  due_date DATE NOT NULL,
  principal_due NUMERIC(14, 2) NOT NULL CHECK (principal_due > 0),
  interest_due NUMERIC(14, 2) NOT NULL CHECK (interest_due >= 0),
  total_due NUMERIC(14, 2) NOT NULL CHECK (
    total_due > 0 AND total_due = principal_due + interest_due
  ),
  paid_at TIMESTAMPTZ,
  paid_by UUID REFERENCES users(id) ON DELETE SET NULL,
  payment_reference VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (application_id, farmer_id, installment_number)
);

CREATE INDEX loan_schedule_due_idx
  ON loan_repayment_schedules (due_date, paid_at);
CREATE INDEX loan_schedule_application_farmer_idx
  ON loan_repayment_schedules (application_id, farmer_id, installment_number);

INSERT INTO permissions (resource, action)
SELECT 'module_loan_management', actions.action
FROM unnest(ARRAY['create', 'read', 'update', 'delete']::VARCHAR[]) AS actions(action)
ON CONFLICT (resource, action) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
JOIN permissions
  ON permissions.resource = 'module_loan_management'
WHERE roles.name = 'admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;
