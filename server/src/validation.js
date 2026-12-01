const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+232\d{8}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ValidationError extends Error {}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requireRecord(value) {
  if (!isRecord(value)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return value;
}

function validateContact(body) {
  const emailValue = body.email;
  const phoneValue = body.phone;

  if (
    (emailValue !== undefined && typeof emailValue !== 'string') ||
    (phoneValue !== undefined && typeof phoneValue !== 'string')
  ) {
    throw new ValidationError('Provide a valid email address or phone number.');
  }

  const email = typeof emailValue === 'string' ? emailValue.trim().toLowerCase() : '';
  const phone = typeof phoneValue === 'string' ? phoneValue.trim() : '';
  const hasEmail = email.length > 0;
  const hasPhone = phone.length > 0;

  if (hasEmail === hasPhone) {
    throw new ValidationError('Provide exactly one email address or phone number.');
  }
  if (hasEmail && (email.length > 254 || !emailPattern.test(email))) {
    throw new ValidationError('Enter a valid email address.');
  }
  if (hasPhone && !phonePattern.test(phone)) {
    throw new ValidationError('Enter a valid +232 phone number with 8 digits.');
  }

  return { email: hasEmail ? email : null, phone: hasPhone ? phone : null };
}

function validatePassword(password, requireMinimumLength) {
  if (typeof password !== 'string') {
    throw new ValidationError('Password is required.');
  }

  const byteLength = Buffer.byteLength(password, 'utf8');
  if (byteLength === 0 || (requireMinimumLength && byteLength < 8)) {
    throw new ValidationError(
      requireMinimumLength
        ? 'Password must be at least 8 bytes long.'
        : 'Password is required.',
    );
  }
  if (byteLength > 72) {
    throw new ValidationError('Password cannot exceed 72 bytes.');
  }

  return password;
}

export function parseSignupInput(value) {
  const body = requireRecord(value);
  if (typeof body.fullName !== 'string') {
    throw new ValidationError('Full name is required.');
  }

  const fullName = body.fullName.trim().replace(/\s+/g, ' ');
  if (fullName.length === 0 || fullName.length > 120) {
    throw new ValidationError('Full name must be between 1 and 120 characters.');
  }

  return {
    fullName,
    ...validateContact(body),
    password: validatePassword(body.password, true),
  };
}

export function parseAdminCreateUserInput(value) {
  const body = requireRecord(value);
  const input = parseSignupInput(body);
  if (!['user', 'agent', 'field_officer'].includes(body.role)) {
    throw new ValidationError('Role must be user, agent, or field_officer.');
  }
  return { ...input, role: body.role };
}

export function parseFarmerInput(value, cloudName) {
  const body = requireRecord(value);
  const fullName = typeof body.fullName === 'string'
    ? body.fullName.trim().replace(/\s+/g, ' ')
    : '';
  const phoneNumber = typeof body.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
  const community = typeof body.community === 'string' ? body.community.trim() : '';
  const cooperativeName = typeof body.cooperativeName === 'string'
    ? body.cooperativeName.trim()
    : '';
  const provinceId = body.provinceId;
  const chiefdomId = body.chiefdomId;
  const profilePhotoUrl = typeof body.profilePhotoUrl === 'string'
    ? body.profilePhotoUrl.trim()
    : '';
  const profilePhotoPublicId = typeof body.profilePhotoPublicId === 'string'
    ? body.profilePhotoPublicId.trim()
    : '';

  if (fullName.length === 0 || fullName.length > 120) {
    throw new ValidationError('Full name must be between 1 and 120 characters.');
  }
  if (!phonePattern.test(phoneNumber)) {
    throw new ValidationError('Enter a valid +232 phone number with 8 digits.');
  }
  if (!Number.isSafeInteger(provinceId) || provinceId < 1) {
    throw new ValidationError('Select a valid province.');
  }
  if (!Number.isSafeInteger(chiefdomId) || chiefdomId < 1) {
    throw new ValidationError('Select a valid chiefdom.');
  }
  if (community.length === 0 || community.length > 160) {
    throw new ValidationError('Community must be between 1 and 160 characters.');
  }
  if (cooperativeName.length === 0 || cooperativeName.length > 160) {
    throw new ValidationError('Cooperative must be between 1 and 160 characters.');
  }
  if (!cloudName || !/^[a-z0-9-]+$/i.test(cloudName)) {
    throw new ValidationError('Cloudinary image uploads are not configured on the server.');
  }

  let photoUrl;
  try {
    photoUrl = new URL(profilePhotoUrl);
  } catch {
    throw new ValidationError('Upload a valid profile photo.');
  }
  if (
    photoUrl.protocol !== 'https:' ||
    photoUrl.hostname !== 'res.cloudinary.com' ||
    !photoUrl.pathname.startsWith(`/${cloudName}/image/upload/`) ||
    profilePhotoPublicId.length === 0 ||
    profilePhotoPublicId.length > 255
  ) {
    throw new ValidationError('Upload a valid profile photo.');
  }

  return {
    fullName,
    phoneNumber,
    provinceId,
    chiefdomId,
    community,
    cooperativeName,
    profilePhotoUrl,
    profilePhotoPublicId,
  };
}

export function parseFarmerReviewInput(value) {
  return parseVerificationInput(value);
}

export function parseVerificationInput(value) {
  const body = requireRecord(value);
  if (body.status === 'verified') {
    return { status: 'verified', rejectionReason: null };
  }
  if (body.status !== 'rejected') {
    throw new ValidationError('Status must be verified or rejected.');
  }

  const rejectionReason =
    typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : '';
  if (rejectionReason.length === 0 || rejectionReason.length > 1000) {
    throw new ValidationError('Provide a rejection reason between 1 and 1000 characters.');
  }
  return { status: 'rejected', rejectionReason };
}

export function parseFarmInput(value, cloudName) {
  const body = requireRecord(value);
  const farmerId = typeof body.farmerId === 'string' ? body.farmerId.trim() : '';
  if (!isValidUuid(farmerId)) {
    throw new ValidationError('Select a valid farmer.');
  }

  if (!Array.isArray(body.boundary) || body.boundary.length < 3 || body.boundary.length > 200) {
    throw new ValidationError('Capture between 3 and 200 farm boundary points.');
  }
  const boundary = body.boundary.map((point) => {
    if (
      !isRecord(point) ||
      typeof point.latitude !== 'number' ||
      !Number.isFinite(point.latitude) ||
      point.latitude < -90 ||
      point.latitude > 90 ||
      typeof point.longitude !== 'number' ||
      !Number.isFinite(point.longitude) ||
      point.longitude < -180 ||
      point.longitude > 180
    ) {
      throw new ValidationError('Farm boundary contains an invalid GPS coordinate.');
    }
    return { latitude: point.latitude, longitude: point.longitude };
  });

  if (
    boundary.length > 3 &&
    boundary[0].latitude === boundary.at(-1).latitude &&
    boundary[0].longitude === boundary.at(-1).longitude
  ) {
    boundary.pop();
  }
  const distinctPoints = new Set(
    boundary.map(({ latitude, longitude }) => `${latitude.toFixed(7)},${longitude.toFixed(7)}`),
  );
  if (boundary.length < 3 || distinctPoints.size < 3) {
    throw new ValidationError('Farm boundary must contain at least 3 distinct points.');
  }

  const areaHectares = calculatePolygonAreaHectares(boundary);
  if (!Number.isFinite(areaHectares) || areaHectares <= 0) {
    throw new ValidationError('Farm boundary must enclose a measurable area.');
  }

  if (!cloudName || !/^[a-z0-9-]+$/i.test(cloudName)) {
    throw new ValidationError('Cloudinary image uploads are not configured on the server.');
  }
  if (!Array.isArray(body.photos) || body.photos.length === 0 || body.photos.length > 5) {
    throw new ValidationError('Upload between 1 and 5 farm photos.');
  }
  const photos = body.photos.map((photo) => {
    const secureUrl = isRecord(photo) && typeof photo.secureUrl === 'string'
      ? photo.secureUrl.trim()
      : '';
    const publicId = isRecord(photo) && typeof photo.publicId === 'string'
      ? photo.publicId.trim()
      : '';
    let photoUrl;
    try {
      photoUrl = new URL(secureUrl);
    } catch {
      throw new ValidationError('Upload valid farm photos.');
    }
    if (
      photoUrl.protocol !== 'https:' ||
      photoUrl.hostname !== 'res.cloudinary.com' ||
      !photoUrl.pathname.startsWith(`/${cloudName}/image/upload/`) ||
      publicId.length === 0 ||
      publicId.length > 255
    ) {
      throw new ValidationError('Upload valid farm photos.');
    }
    return { secureUrl, publicId };
  });
  if (new Set(photos.map((photo) => photo.publicId)).size !== photos.length) {
    throw new ValidationError('Each farm photo must be unique.');
  }

  return { farmerId, boundary, areaHectares, photos };
}

function calculatePolygonAreaHectares(points) {
  const earthRadiusMeters = 6_371_008.8;
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const currentLatitude = current.latitude * Math.PI / 180;
    const nextLatitude = next.latitude * Math.PI / 180;
    const longitudeDifference = (next.longitude - current.longitude) * Math.PI / 180;
    area += longitudeDifference * (
      2 + Math.sin(currentLatitude) + Math.sin(nextLatitude)
    );
  }
  return Number((Math.abs(area * earthRadiusMeters ** 2 / 2) / 10_000).toFixed(6));
}

export function isValidUuid(value) {
  return typeof value === 'string' && uuidPattern.test(value);
}

export function parseLoginInput(value) {
  const body = requireRecord(value);
  return {
    ...validateContact(body),
    password: validatePassword(body.password, false),
  };
}

export function parseForgotPasswordInput(value) {
  const body = requireRecord(value);
  if (typeof body.email !== 'string') {
    throw new ValidationError('Enter the email address associated with your account.');
  }
  const email = body.email.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email)) {
    throw new ValidationError('Enter a valid email address.');
  }
  return { email };
}

export function parseResetPasswordInput(value) {
  const body = requireRecord(value);
  if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
    throw new ValidationError('The password reset link is invalid or expired.');
  }
  return {
    token: body.token,
    password: validatePassword(body.password, true),
  };
}
