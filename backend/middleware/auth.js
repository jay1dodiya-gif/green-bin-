/* ============================================================
   MIDDLEWARE: auth.js  v2
   JWT verify + role guard + optional auth
   ============================================================ */
const jwt  = require('jsonwebtoken');
const User = require('../models/User');

const SECRET = process.env.JWT_SECRET || 'swachhcity_sih_super_secret_2024_change_in_prod';

/* ── Verify JWT ── */
const protect = async (req, res, next) => {
  try {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer '))
      return res.status(401).json({ success:false, message:'No token provided.' });

    const token = h.split(' ')[1];
    if (!token)
      return res.status(401).json({ success:false, message:'Token missing.' });

    let decoded;
    try { decoded = jwt.verify(token, SECRET); }
    catch(e) {
      const msg = e.name === 'TokenExpiredError' ? 'Token expired. Please log in again.' : 'Invalid token.';
      return res.status(401).json({ success:false, message: msg });
    }

    const user = await User.findById(decoded.id).select('-password -otp -otpExpiry');
    if (!user)
      return res.status(401).json({ success:false, message:'User not found. Token invalid.' });
    if (!user.isActive)
      return res.status(403).json({ success:false, message:'Account is deactivated.' });

    req.user = user;
    next();
  } catch(err) {
    return res.status(401).json({ success:false, message:'Authentication failed.' });
  }
};

/* ── Optional auth (don't fail if no token) ── */
const optionalAuth = async (req, res, next) => {
  try {
    const h = req.headers.authorization;
    if (h && h.startsWith('Bearer ')) {
      const decoded = jwt.verify(h.split(' ')[1], SECRET);
      req.user = await User.findById(decoded.id).select('-password -otp -otpExpiry');
    }
  } catch { /* ignore */ }
  next();
};

/* ── Role guard ── */
const allow = (...roles) => (req, res, next) => {
  if (!req.user)
    return res.status(401).json({ success:false, message:'Not authenticated.' });
  if (!roles.includes(req.user.role))
    return res.status(403).json({ success:false, message:`Access denied for role '${req.user.role}'.` });
  next();
};

module.exports = { protect, optionalAuth, allow };
