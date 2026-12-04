const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

/**
 * Collect express-validator errors and pass a formatted 422 AppError to the global error handler.
 */
function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) {
    return next();
  }

  const errors = result.array({ onlyFirstError: false }).map((err) => ({
    field: err.path || err.param || 'body',
    message: err.msg,
  }));

  return next(new AppError('Validation failed', 422, errors));
}

module.exports = validate;
