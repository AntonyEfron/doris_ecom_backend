const jwt = require('jsonwebtoken');

function getJwtSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET environment variable is not configured');
  }
  return process.env.JWT_SECRET;
}

function signToken(payload) {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function getCookieOptions() {
  const days = Number(process.env.JWT_COOKIE_EXPIRES_IN) || 7;
  return {
    expires: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  };
}

/**
 * Issue a signed JWT, set it as an httpOnly cookie, and send the standard JSON response.
 */
function sendTokenResponse(user, statusCode, res) {
  const token = signToken({ id: user._id.toString(), role: user.role });

  res.cookie('token', token, getCookieOptions());

  const userObj = typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete userObj.password;

  return res.status(statusCode).json({
    success: true,
    data: {
      user: userObj,
      token,
    },
  });
}

function clearTokenCookie(res) {
  res.cookie('token', '', {
    expires: new Date(0),
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

module.exports = {
  signToken,
  verifyToken,
  sendTokenResponse,
  clearTokenCookie,
};
