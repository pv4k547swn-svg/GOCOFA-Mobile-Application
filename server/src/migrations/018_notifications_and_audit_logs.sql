CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(120) NOT NULL CHECK (BTRIM(title) <> ''),
  message VARCHAR(2000) NOT NULL CHECK (BTRIM(message) <> ''),
  audience VARCHAR(12) NOT NULL CHECK (audience IN ('all', 'selected')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX notifications_created_at_idx ON notifications (created_at DESC, id DESC);

CREATE TABLE notification_recipients (
  notification_id UUID NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX notification_recipients_user_created_idx
  ON notification_recipients (user_id, created_at DESC, notification_id);

CREATE INDEX notification_recipients_user_unread_idx
  ON notification_recipients (user_id, notification_id)
  WHERE read_at IS NULL;

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(50) NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  action VARCHAR(12) NOT NULL CHECK (action IN ('create', 'update', 'delete', 'upload')),
  resource VARCHAR(120) NOT NULL,
  route_pattern VARCHAR(255) NOT NULL,
  resource_id VARCHAR(120),
  request_method VARCHAR(8) NOT NULL,
  changed_fields JSONB NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(changed_fields) = 'array'),
  status_code SMALLINT NOT NULL CHECK (status_code BETWEEN 200 AND 299),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX audit_logs_created_at_idx ON audit_logs (created_at DESC, id DESC);
CREATE INDEX audit_logs_actor_created_idx ON audit_logs (actor_id, created_at DESC);
CREATE INDEX audit_logs_resource_created_idx ON audit_logs (resource, created_at DESC);

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
JOIN permissions
  ON permissions.resource = 'module_notifications_audit_logs'
 AND permissions.action = 'read'
WHERE roles.name IN ('agent', 'field_officer')
ON CONFLICT (role_id, permission_id) DO NOTHING;
