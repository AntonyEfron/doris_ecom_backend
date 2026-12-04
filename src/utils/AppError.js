/**
 * Operational application error with HTTP status code and optional field-level errors.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, errors = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = true;
    if (errors && Array.isArray(errors) && errors.length > 0) {
      this.errors = errors;
    }
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
