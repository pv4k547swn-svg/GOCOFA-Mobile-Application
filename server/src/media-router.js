import { createHash } from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';

import { config } from './config.js';
import {
  DEFAULT_MAX_DIMENSION,
  PROFILE_MAX_DIMENSION,
  optimizeImage,
} from './image-optimizer.js';
import { requireAnyPermission, requireAuth } from './middleware/auth.js';

const router = Router();
const uploadFolder = 'gocofa/farmers';
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
});

router.use(requireAuth);

function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = config.cloudinary;
  return Boolean(cloudName && apiKey && apiSecret);
}

function createUploadSignature(uploadFolder) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signatureBase = `folder=${uploadFolder}&timestamp=${timestamp}${config.cloudinary.apiSecret}`;
  return {
    timestamp,
    signature: createHash('sha1').update(signatureBase).digest('hex'),
  };
}

function signatureHandler(uploadFolder) {
  return (_request, response) => {
    if (!isCloudinaryConfigured()) {
      return response.status(503).json({
        error: 'Cloudinary image uploads are not configured on the server.',
      });
    }

    return response.json({
      cloudName: config.cloudinary.cloudName,
      apiKey: config.cloudinary.apiKey,
      folder: uploadFolder,
      ...createUploadSignature(uploadFolder),
    });
  };
}

function uploadHandler(uploadFolder) {
  return async (request, response) => {
    if (!request.file || !request.file.mimetype.startsWith('image/')) {
      return response.status(400).json({ error: 'Choose a supported image file.' });
    }
    if (!isCloudinaryConfigured()) {
      return response.status(503).json({
        error: 'Cloudinary image uploads are not configured on the server.',
      });
    }

    const { cloudName, apiKey } = config.cloudinary;
    const optimized = await optimizeImage(request.file.buffer, {
      maxDimension:
        uploadFolder === 'gocofa/user-profiles' ? PROFILE_MAX_DIMENSION : DEFAULT_MAX_DIMENSION,
    });
    const uploadBuffer = optimized?.buffer ?? request.file.buffer;
    const uploadType = optimized?.contentType ?? request.file.mimetype;
    const originalName = request.file.originalname || 'image';
    const uploadName = optimized
      ? `${originalName.replace(/\.[^./\\]+$/, '') || 'image'}.${optimized.extension}`
      : originalName;

    const { timestamp, signature } = createUploadSignature(uploadFolder);
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([uploadBuffer], { type: uploadType }),
      uploadName,
    );
    formData.append('api_key', apiKey);
    formData.append('folder', uploadFolder);
    formData.append('timestamp', String(timestamp));
    formData.append('signature', signature);

    let cloudinaryResponse;
    try {
      cloudinaryResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
        { method: 'POST', body: formData },
      );
    } catch {
      return response.status(502).json({
        error: 'The server could not reach Cloudinary. Try again when the connection is available.',
      });
    }

    let payload;
    try {
      payload = await cloudinaryResponse.json();
    } catch {
      return response.status(502).json({ error: 'Cloudinary returned an unreadable response.' });
    }

    if (!cloudinaryResponse.ok) {
      const message =
        typeof payload?.error?.message === 'string'
          ? payload.error.message
          : 'Cloudinary could not upload this image.';
      return response.status(502).json({ error: message });
    }
    if (
      typeof payload?.public_id !== 'string' ||
      typeof payload.secure_url !== 'string' ||
      typeof payload.width !== 'number' ||
      typeof payload.height !== 'number' ||
      typeof payload.format !== 'string'
    ) {
      return response.status(502).json({ error: 'Cloudinary returned invalid image details.' });
    }

    return response.json({
      public_id: payload.public_id,
      secure_url: payload.secure_url,
      width: payload.width,
      height: payload.height,
      format: payload.format,
    });
  };
}

router.post(
  '/signature',
  requireAnyPermission('module_farmer_management', ['create', 'update']),
  signatureHandler(uploadFolder),
);
router.post(
  '/upload',
  requireAnyPermission('module_farmer_management', ['create', 'update']),
  upload.single('file'),
  uploadHandler(uploadFolder),
);
router.post(
  '/farms/signature',
  requireAnyPermission('module_farm_gps_mapping', ['create', 'update']),
  signatureHandler('gocofa/farms'),
);
router.post(
  '/farms/upload',
  requireAnyPermission('module_farm_gps_mapping', ['create', 'update']),
  upload.single('file'),
  uploadHandler('gocofa/farms'),
);
router.post(
  '/purchases/upload',
  requireAnyPermission('module_cocoa_purchasing', ['create', 'update']),
  upload.single('file'),
  uploadHandler('gocofa/cocoa-purchases'),
);
router.post(
  '/products/upload',
  requireAnyPermission('module_product_management', ['create', 'update']),
  upload.single('file'),
  uploadHandler('gocofa/products'),
);
router.post(
  '/profile/upload',
  upload.single('file'),
  uploadHandler('gocofa/user-profiles'),
);

router.use((error, _request, response, next) => {
  if (!(error instanceof multer.MulterError)) {
    return next(error);
  }
  if (error.code === 'LIMIT_FILE_SIZE') {
    return response.status(413).json({ error: 'Image must be 10 MB or smaller.' });
  }
  return response.status(400).json({ error: 'Choose one image to upload.' });
});

export default router;
