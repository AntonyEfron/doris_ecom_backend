const { v2: cloudinary } = require('cloudinary');

function configureCloudinary() {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

configureCloudinary();

function isCloudinaryConfigured() {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  return Boolean(
    CLOUDINARY_CLOUD_NAME &&
      CLOUDINARY_API_KEY &&
      CLOUDINARY_API_SECRET &&
      !CLOUDINARY_API_SECRET.includes('your_api_secret')
  );
}

/**
 * Stream an in-memory image buffer directly to Cloudinary.
 */
function uploadBufferToCloudinary(buffer, options = {}) {
  configureCloudinary();

  return new Promise((resolve, reject) => {
    const uploadOptions = {
      folder: options.folder || 'doris/uploads',
      resource_type: 'image',
      transformation: [
        { width: 1600, height: 1600, crop: 'limit' },
        { quality: 'auto:good', fetch_format: 'auto' },
      ],
      ...options,
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) return reject(error);
      const optimizedUrl = cloudinary.url(result.public_id, {
        secure: true,
        fetch_format: 'auto',
        quality: 'auto',
      });
      return resolve({
        url: result.secure_url,
        optimizedUrl,
        publicId: result.public_id,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes,
      });
    });

    stream.end(buffer);
  });
}

async function deleteFromCloudinary(publicId) {
  configureCloudinary();
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
}

module.exports = {
  cloudinary,
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
};
