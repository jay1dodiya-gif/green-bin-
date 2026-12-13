const r = require('express').Router();
const { protect, allow } = require('../middleware/auth');
const User = require('../models/User');

/* GET /api/users — admin/supervisor */
r.get('/', protect, allow('admin','supervisor'), async (req, res, next) => {
  try {
    const { role, city, search, sort='newest', page=1, limit=50 } = req.query;
    const f = {};
    if (role && role!=='all') f.role = role;
    if (city) f.city = new RegExp(city,'i');
    if (search) f.$or = [{ name:{$regex:search,$options:'i'} }, { email:{$regex:search,$options:'i'} }];
    const sortMap = { newest:{createdAt:-1}, oldest:{createdAt:1}, name:{name:1}, reports:{totalReports:-1}, points:{civicPoints:-1} };
    const skip  = (parseInt(page)-1)*parseInt(limit);
    const total = await User.countDocuments(f);
    const users = await User.find(f).select('-password -otp -otpExpiry').sort(sortMap[sort]||{createdAt:-1}).skip(skip).limit(parseInt(limit));
    res.json({ success:true, count:total, users });
  } catch(err) { next(err); }
});

/* GET /api/users/:id */
r.get('/:id', protect, async (req, res, next) => {
  try {
    const u = await User.findById(req.params.id).select('-password -otp -otpExpiry');
    if (!u) return res.status(404).json({ success:false, message:'User not found.' });
    res.json({ success:true, user:u });
  } catch(err) { next(err); }
});

/* PATCH /api/users/:id/deactivate */
r.patch('/:id/deactivate', protect, allow('admin'), async (req, res, next) => {
  try {
    const u = await User.findByIdAndUpdate(req.params.id, { isActive:false }, { new:true }).select('-password');
    if (!u) return res.status(404).json({ success:false, message:'User not found.' });
    res.json({ success:true, user:u });
  } catch(err) { next(err); }
});

module.exports = r;
