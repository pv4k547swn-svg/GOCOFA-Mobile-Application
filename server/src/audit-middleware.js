const writeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const sensitiveFieldPattern =
  /password|token|secret|proof|public.?id|photo|image|file|authorization|credential|latitude|longitude|location/i;

function isExcludedRequest(request) {
  const path = request.path;
  return (
    (request.method === 'POST' && (
      path === '/api/auth/login' ||
      path === '/api/admin/reports' ||
      path.endsWith('/signature')
    ))
  );
}

function getChangedFields(request) {
  const body = request.body;
  const fields = body && typeof body === 'object' && !Array.isArray(body)
    ? Object.keys(body).filter((field) => !sensitiveFieldPattern.test(field))
    : [];
  if (request.file || request.files) fields.push('uploaded_file');
  return [...new Set(fields)].sort();
}

function getRoutePattern(request) {
  const routePath = typeof request.route?.path === 'string'
    ? request.route.path
    : request.path;
  return `${request.baseUrl ?? ''}${routePath}`.slice(0, 255);
}

function getResource(routePattern) {
  const segments = routePattern.split('/').filter(Boolean);
  return segments.length >= 3
    ? `/${segments.slice(0, 3).join('/')}`.slice(0, 120)
    : routePattern.slice(0, 120);
}

function getResourceId(request, responseBody) {
  const routeParam = Object.entries(request.params ?? {}).find(([key, value]) =>
    /id$|code$|number$/i.test(key) && typeof value === 'string',
  );
  if (routeParam) return routeParam[1].slice(0, 120);

  let payload;
  try {
    const body = Buffer.isBuffer(responseBody) ? responseBody.toString('utf8') : responseBody;
    payload = typeof body === 'string' ? JSON.parse(body) : body;
  } catch {
    return null;
  }
  if (!payload || typeof payload !== 'object') return null;

  const candidates = [
    payload.id,
    payload.notification?.id,
    payload.user?.id,
    payload.farmer?.id,
    payload.farm?.id,
    payload.purchase?.id,
    payload.product?.id,
    payload.order?.id,
  ];
  const id = candidates.find((candidate) => typeof candidate === 'string');
  return id ? id.slice(0, 120) : null;
}

async function insertAuditLog(pool, request, response, responseBody) {
  const routePattern = getRoutePattern(request);
  const resource = getResource(routePattern);
  const resourceId = response.locals.auditResourceId ?? getResourceId(request, responseBody);
  const method = request.method;
  const action = request.baseUrl === '/api/media'
    ? 'upload'
    : method === 'POST'
      ? 'create'
      : method === 'DELETE'
        ? 'delete'
        : 'update';
  const changedFields = JSON.stringify(getChangedFields(request));
  const statusCode = response.statusCode;
  const actorId = request.auth?.userId ??
    (routePattern === '/api/auth/signup' ? getResourceId(request, responseBody) : null);

  if (actorId) {
    const result = await pool.query(
      `INSERT INTO audit_logs (
         actor_id, actor_role, actor_name, action, resource, route_pattern,
         resource_id, request_method, changed_fields, status_code
       )
       SELECT users.id, roles.name, users.full_name, $2, $3, $4, $5, $6, $7::jsonb, $8
       FROM users
       JOIN roles ON roles.id = users.role_id
       WHERE users.id = $1
       RETURNING id`,
      [
        actorId,
        action,
        resource,
        routePattern,
        resourceId,
        method,
        changedFields,
        statusCode,
      ],
    );
    if (result.rowCount !== 1) {
      throw new Error('The audit actor could not be resolved.');
    }
    return;
  }

  const result = await pool.query(
    `INSERT INTO audit_logs (
       actor_role, actor_name, action, resource, route_pattern,
       resource_id, request_method, changed_fields, status_code
     )
     VALUES ('anonymous', 'Anonymous', $1, $2, $3, $4, $5, $6::jsonb, $7)
     RETURNING id`,
    [action, resource, routePattern, resourceId, method, changedFields, statusCode],
  );
  if (result.rowCount !== 1) {
    throw new Error('The anonymous audit event could not be stored.');
  }
}

export function auditSuccessfulWrites(pool) {
  return (request, response, next) => {
    if (!writeMethods.has(request.method) || isExcludedRequest(request)) {
      return next();
    }

    const send = response.send.bind(response);
    let auditAttempted = false;
    response.send = (body) => {
      if (
        auditAttempted ||
        response.statusCode < 200 ||
        response.statusCode >= 300
      ) {
        return send(body);
      }

      auditAttempted = true;
      return insertAuditLog(pool, request, response, body)
        .then(() => send(body))
        .catch((error) => {
          console.error(
            'Unable to record API audit activity:',
            error instanceof Error ? error.message : 'Unknown error',
          );
          response.statusCode = 500;
          response.removeHeader('Content-Length');
          response.removeHeader('Content-Disposition');
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          return send(JSON.stringify({
            error: 'The operation may have completed, but its audit record could not be saved. Contact an administrator before retrying.',
          }));
        });
    };
    return next();
  };
}
