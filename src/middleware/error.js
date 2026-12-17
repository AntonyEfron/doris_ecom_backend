const AppError = require('../utils/AppError');

function handleCastErrorDB(err) {
  return new AppError(`Invalid ${err.path}: ${err.value}`, 400);
}

function handleDuplicateFieldsDB(err) {
  const keyValues = err.keyValue || {};
  const fields = Object.keys(keyValues);
  const errors = fields.map((field) => ({
    field,
    message: `Duplicate value '${keyValues[field]}' for ${field}`,
  }));
  const message =
    fields.length > 0
      ? `Duplicate value for field(s): ${fields.join(', ')}`
      : 'Duplicate field value entered';
  return new AppError(message, 409, errors);
}

function handleValidationErrorDB(err) {
  const errors = Object.values(err.errors || {}).map((el) => ({
    field: el.path,
    message: el.message,
  }));
  return new AppError('Validation failed', 422, errors);
}

function handleJWTError() {
  return new AppError('Invalid authentication token. Please log in again.', 401);
}

function handleJWTExpiredError() {
  return new AppError('Your authentication token has expired. Please log in again.', 401);
}

function handleMalformedJSONError() {
  return new AppError('Invalid JSON payload in request body', 400);
}

function handleMulterError(err) {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return new AppError('Uploaded file is too large. Maximum size is 25 MB per image.', 400);
  }
  if (err.code === 'LIMIT_FILE_COUNT') {
    return new AppError('Too many files uploaded at once.', 400);
  }
  return new AppError(err.message || 'File upload failed', 400);
}

function notFound(req, res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let error = err;

  if (!(error instanceof AppError)) {
    if (error.name === 'CastError') {
      error = handleCastErrorDB(error);
    } else if (error.code === 11000) {
      error = handleDuplicateFieldsDB(error);
    } else if (error.name === 'ValidationError') {
      error = handleValidationErrorDB(error);
    } else if (error.name === 'JsonWebTokenError') {
      error = handleJWTError();
    } else if (error.name === 'TokenExpiredError') {
      error = handleJWTExpiredError();
    } else if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
      error = handleMalformedJSONError();
    } else if (error.name === 'MulterError') {
      error = handleMulterError(error);
    } else if (typeof error.http_code === 'number') {
      const code = error.http_code >= 400 && error.http_code < 600 ? error.http_code : 502;
      error = new AppError(error.message || 'Image upload failed', code);
    }
  }

  const statusCode = error.statusCode || 500;
  const isProduction = process.env.NODE_ENV === 'production';

  if (statusCode >= 500) {
    console.error(`[ERROR] ${req.method} ${req.originalUrl}`, err);
  }

  const message =
    isProduction && !error.isOperational
      ? 'Something went wrong. Please try again later.'
      : error.message || 'Internal server error';

  const payload = {
    success: false,
    message,
  };

  if (error.errors && Array.isArray(error.errors) && error.errors.length > 0) {
    payload.errors = error.errors;
  }

  if (!isProduction && err.stack) {
    payload.stack = err.stack;
  }

  return res.status(statusCode).json(payload);
}

module.exports = {
  notFound,
  errorHandler,
};
