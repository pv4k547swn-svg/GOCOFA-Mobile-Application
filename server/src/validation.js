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

export function parseUserProfileInput(value) {
  const body = requireRecord(value);
  const fullName = typeof body.fullName === 'string'
    ? body.fullName.trim().replace(/\s+/g, ' ')
    : '';
  if (fullName.length === 0 || fullName.length > 120) {
    throw new ValidationError('Full name must be between 1 and 120 characters.');
  }

  const hasEmail = Object.hasOwn(body, 'email');
  const hasPhone = Object.hasOwn(body, 'phone');
  if (hasEmail && hasPhone) {
    throw new ValidationError('Update only the contact method used to register this account.');
  }

  const contact = hasEmail || hasPhone ? validateContact(body) : null;
  const currentPassword =
    typeof body.currentPassword === 'string' ? body.currentPassword : '';
  if (contact && currentPassword.length === 0) {
    throw new ValidationError('Enter your current password to change your contact details.');
  }
  if (currentPassword.length > 72) {
    throw new ValidationError('Password cannot exceed 72 bytes.');
  }

  return { fullName, contact, currentPassword };
}

export function parsePasswordChangeInput(value) {
  const body = requireRecord(value);
  const currentPassword = validatePassword(body.currentPassword, false);
  const newPassword = validatePassword(body.newPassword, true);
  if (currentPassword === newPassword) {
    throw new ValidationError('Choose a new password different from your current password.');
  }
  return { currentPassword, newPassword };
}

export function parseUserProfilePhotoInput(value, cloudName) {
  const body = requireRecord(value);
  return {
    photo: parseCloudinaryImage(
      body.photo,
      cloudName,
      'Upload a valid profile photo.',
    ),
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
  const district = typeof body.district === 'string' ? body.district.trim() : '';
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
  if (district.length === 0 || district.length > 100) {
    throw new ValidationError('District must be between 1 and 100 characters.');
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
    district,
    community,
    cooperativeName,
    profilePhotoUrl,
    profilePhotoPublicId,
  };
}

export function parseFarmerReviewInput(value) {
  return parseVerificationInput(value);
}

export function parseProductInput(value, cloudName) {
  const body = requireRecord(value);
  const name = typeof body.name === 'string'
    ? body.name.trim().replace(/\s+/g, ' ')
    : '';
  const sourceReceiptId = body.sourceReceiptId === undefined || body.sourceReceiptId === null
    ? null
    : typeof body.sourceReceiptId === 'string'
      ? body.sourceReceiptId.trim()
      : '';
  if (name.length === 0 || name.length > 120) {
    throw new ValidationError('Product name must be between 1 and 120 characters.');
  }
  if (sourceReceiptId !== null && !isValidUuid(sourceReceiptId)) {
    throw new ValidationError('Select a valid inventory source.');
  }
  if (typeof body.available !== 'boolean') {
    throw new ValidationError('Choose whether this product is available.');
  }
  const quantityKg = parsePurchaseDecimal(body.quantityKg, 'Quantity in kilograms', 11, 3);
  const pricePerKg = parsePurchaseDecimal(body.pricePerKg, 'Price per kilogram', 10, 2);

  let photo = null;
  if (sourceReceiptId === null) {
    if (!cloudName || !/^[a-z0-9-]+$/i.test(cloudName)) {
      throw new ValidationError('Cloudinary image uploads are not configured on the server.');
    }
    photo = parseCloudinaryImage(body.photo, cloudName, 'Upload a valid product photo.');
  }

  return { name, sourceReceiptId, quantityKg, pricePerKg, available: body.available, photo };
}

export function parseMarketplaceOrderInput(value) {
  const body = requireRecord(value);
  const productCode = typeof body.productCode === 'string' ? body.productCode.trim() : '';
  if (productCode.length === 0 || productCode.length > 40) {
    throw new ValidationError('Select a valid Marketplace product.');
  }
  const quantityKg = parsePurchaseDecimal(body.quantityKg, 'Order quantity in kilograms', 11, 3);
  return { productCode, quantityKg };
}

export function parseMarketplaceCartQuantityInput(value) {
  const body = requireRecord(value);
  return {
    quantityKg: parsePurchaseDecimal(body.quantityKg, 'Cart quantity in kilograms', 11, 3),
  };
}

export function parseMarketplaceThemeInput(value) {
  const body = requireRecord(value);
  if (body.theme !== 'dark' && body.theme !== 'light') {
    throw new ValidationError('Theme must be dark or light.');
  }
  return { theme: body.theme };
}

export function parseMarketplaceOrderReviewInput(value) {
  const body = requireRecord(value);
  if (body.status === 'confirmed') {
    return { status: 'confirmed', rejectionReason: null };
  }
  if (body.status !== 'rejected') {
    throw new ValidationError('Status must be confirmed or rejected.');
  }

  const rejectionReason =
    typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : '';
  if (rejectionReason.length === 0 || rejectionReason.length > 1000) {
    throw new ValidationError('Provide a rejection reason between 1 and 1000 characters.');
  }
  return { status: 'rejected', rejectionReason };
}

export function parseCocoaPurchaseInput(value, cloudName) {
  const body = requireRecord(value);
  const farmerId = typeof body.farmerId === 'string' ? body.farmerId.trim() : '';
  const farmId = body.farmId === undefined || body.farmId === null
    ? null
    : typeof body.farmId === 'string'
      ? body.farmId.trim()
      : '';
  if (!isValidUuid(farmerId)) {
    throw new ValidationError('Select a valid farmer.');
  }
  if (farmId !== null && !isValidUuid(farmId)) {
    throw new ValidationError('Select a valid farm.');
  }

  const costPerKg = parsePurchaseDecimal(body.costPerKg, 'Cost per kilogram', 10, 2);
  const quantityKg = parsePurchaseDecimal(body.quantityKg, 'Quantity in kilograms', 11, 3);
  const paymentMethod = body.paymentMethod;
  if (!['cash', 'mobile_money', 'bank'].includes(paymentMethod)) {
    throw new ValidationError('Select Cash, Mobile Money, or Bank as the payment type.');
  }
  const paymentProvider = body.paymentProvider === undefined || body.paymentProvider === null
    ? null
    : body.paymentProvider;
  if (
    paymentProvider !== null &&
    !['africell', 'orange'].includes(paymentProvider)
  ) {
    throw new ValidationError('Select Africell Money or Orange Money as the mobile money provider.');
  }

  const latitude = body.latitude;
  const longitude = body.longitude;
  const capturedAtValue = body.locationCapturedAt;
  const hasGpsData = [latitude, longitude, capturedAtValue]
    .some((value) => value !== undefined && value !== null);
  let normalizedLatitude = null;
  let normalizedLongitude = null;
  let normalizedCapturedAt = null;
  if (hasGpsData) {
    if (
      typeof latitude !== 'number' ||
      !Number.isFinite(latitude) ||
      latitude < -90 ||
      latitude > 90 ||
      typeof longitude !== 'number' ||
      !Number.isFinite(longitude) ||
      longitude < -180 ||
      longitude > 180
    ) {
      throw new ValidationError('Provide a complete and valid GPS location, or omit it.');
    }

    const capturedAtMilliseconds = typeof capturedAtValue === 'string'
      ? Date.parse(capturedAtValue)
      : Number.NaN;
    if (!Number.isFinite(capturedAtMilliseconds)) {
      throw new ValidationError('Provide a GPS capture time with the location coordinates.');
    }
    const now = Date.now();
    if (
      capturedAtMilliseconds < now - 10 * 60 * 1000 ||
      capturedAtMilliseconds > now + 60 * 1000
    ) {
      throw new ValidationError('Capture a fresh GPS location before submitting the purchase.');
    }

    normalizedLatitude = latitude;
    normalizedLongitude = longitude;
    normalizedCapturedAt = new Date(capturedAtMilliseconds).toISOString();
  }

  if (!cloudName || !/^[a-z0-9-]+$/i.test(cloudName)) {
    throw new ValidationError('Cloudinary image uploads are not configured on the server.');
  }
  if (!Array.isArray(body.photos) || body.photos.length === 0 || body.photos.length > 5) {
    throw new ValidationError('Upload between 1 and 5 cocoa purchase photos.');
  }
  const photos = body.photos.map((photo) =>
    parseCloudinaryImage(photo, cloudName, 'Upload valid cocoa purchase photos.'));
  if (new Set(photos.map((photo) => photo.publicId)).size !== photos.length) {
    throw new ValidationError('Each cocoa purchase photo must be unique.');
  }

  const paymentProof = body.paymentProof === undefined || body.paymentProof === null
    ? null
    : parseCloudinaryImage(body.paymentProof, cloudName, 'Upload a valid payment proof.');
  if (paymentMethod === 'mobile_money' && paymentProvider === null) {
    throw new ValidationError('Select Africell Money or Orange Money for Mobile Money payments.');
  }
  if (paymentMethod === 'bank' && paymentProvider !== null) {
    throw new ValidationError('Bank payments do not use a Mobile Money provider.');
  }
  if (paymentMethod === 'cash' && (paymentProvider !== null || paymentProof !== null)) {
    throw new ValidationError('Cash payments do not require a provider or payment proof.');
  }
  if (paymentMethod !== 'cash' && paymentProof === null) {
    throw new ValidationError('Upload payment proof for Mobile Money or Bank payments.');
  }

  return {
    farmerId,
    farmId,
    costPerKg,
    quantityKg,
    paymentMethod,
    paymentProvider,
    paymentProof,
    latitude: normalizedLatitude,
    longitude: normalizedLongitude,
    locationCapturedAt: normalizedCapturedAt,
    photos,
  };
}

function parseCloudinaryImage(value, cloudName, errorMessage) {
  const secureUrl = isRecord(value) && typeof value.secureUrl === 'string'
    ? value.secureUrl.trim()
    : '';
  const publicId = isRecord(value) && typeof value.publicId === 'string'
    ? value.publicId.trim()
    : '';
  let photoUrl;
  try {
    photoUrl = new URL(secureUrl);
  } catch {
    throw new ValidationError(errorMessage);
  }
  if (
    photoUrl.protocol !== 'https:' ||
    photoUrl.hostname !== 'res.cloudinary.com' ||
    !photoUrl.pathname.startsWith(`/${cloudName}/image/upload/`) ||
    publicId.length === 0 ||
    publicId.length > 255
  ) {
    throw new ValidationError(errorMessage);
  }
  return { secureUrl, publicId };
}

function parsePurchaseDecimal(value, label, integerDigits, decimalPlaces) {
  const text = typeof value === 'string' || typeof value === 'number'
    ? String(value).trim()
    : '';
  const pattern = new RegExp(`^\\d{1,${integerDigits}}(?:\\.\\d{1,${decimalPlaces}})?$`);
  if (!pattern.test(text) || !Number.isFinite(Number(text)) || Number(text) <= 0) {
    throw new ValidationError(`${label} must be a positive number with up to ${decimalPlaces} decimal places.`);
  }
  return text;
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

  const latitude = body.latitude;
  const longitude = body.longitude;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new ValidationError('Capture a valid farm GPS location.');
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

  return { farmerId, latitude, longitude, boundary, areaHectares, photos };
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

export function parsePasswordResetRequestInput(value) {
  return validateContact(requireRecord(value));
}

export function parsePasswordResetInput(value) {
  const body = requireRecord(value);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!/^[0-9a-f]{64}$/i.test(token)) {
    throw new ValidationError('This password reset link is invalid or has expired.');
  }
  return {
    token,
    newPassword: validatePassword(body.newPassword, true),
  };
}
