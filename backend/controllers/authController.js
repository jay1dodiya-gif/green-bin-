/* ============================================================
   CONTROLLER: authController.js  v2
   Register, Login, OTP verify, Me, Update profile
   Roles: citizen | driver | supervisor | admin
   ============================================================ */
const jwt  = require('jsonwebtoken');
const User = require('../models/User');
const Notification = require('../models/Notification');

const SECRET  = process.env.JWT_SECRET     || 'swachhcity_sih_super_secret_2024_change_in_prod';
const EXPIRES = process.env.JWT_EXPIRES_IN || '7d';

const signToken = id => jwt.sign({ id }, SECRET, { expiresIn: EXPIRES });

const sendToken = (user, code, res) => {
  const token = signToken(user._id);
  res.status(code).json({
    success: true, token,
    user: {
      id          : user._id,
      name        : user.name,
      email       : user.email,
      phone       : user.phone,
      role        : user.role,
      city        : user.city,
      ward        : user.ward,
      state       : user.state,
      avatar      : user.avatar,
      civicPoints : user.civicPoints,
      totalReports: user.totalReports,
      resolvedReports: user.resolvedReports,
      isVerified  : user.isVerified,
      vehicle     : user.vehicle,
      dutyStatus  : user.dutyStatus,
    },
  });
};

/* ── REGISTER ──────────────────────────────────── */
exports.register = async (req, res, next) => {
  try {
    const { name, email, password, phone, city, ward, state, role } = req.body;

    if (!name || !email || !password)
      return res.status(400).json({ success:false, message:'Name, email and password are required.' });

    if (await User.findOne({ email: email.toLowerCase() }))
      return res.status(400).json({ success:false, message:'Email already registered.' });

    // Only allow citizen/driver self-register; supervisor/admin created by admin
    const safeRole = ['citizen','driver'].includes(role) ? role : 'citizen';

    const user = await new User({ name, email, password, phone, city, ward, state, role: safeRole }).save();

    // Welcome notification
    await Notification.create({
      recipient: user._id,
      type: 'system',
      title: 'Welcome to SwachhCity! 🎉',
      message: `Hello ${user.name}! Your account is ready. Start reporting waste issues in your area.`,
      icon: 'star',
    });

    sendToken(user, 201, res);
  } catch(err) { next(err); }
};

/* ── LOGIN ─────────────────────────────────────── */
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password)
      return res.status(400).json({ success:false, message:'Email and password required.' });

    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user || !(await user.comparePassword(password)))
      return res.status(401).json({ success:false, message:'Invalid email or password.' });

    if (!user.isActive)
      return res.status(403).json({ success:false, message:'Account deactivated. Contact admin.' });

    user.lastLogin = new Date();
    await user.save({ validateBeforeSave: false });

    sendToken(user, 200, res);
  } catch(err) { next(err); }
};

/* ── GENERATE OTP ──────────────────────────────── */
exports.sendOTP = async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase() }).select('+otp +otpExpiry');
    if (!user) return res.status(404).json({ success:false, message:'Email not found.' });

    const otp = user.generateOTP();
    await user.save({ validateBeforeSave: false });

    // In production: send via email/SMS. Here we return it for demo.
    console.log(`🔐 OTP for ${email}: ${otp}`);

    // Try to send email (non-blocking)
    try {
      const nodemailer = require('nodemailer');
      const t = nodemailer.createTransport({
        host: process.env.EMAIL_HOST, port: parseInt(process.env.EMAIL_PORT||587),
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
      });
      await t.sendMail({
        from: `SwachhCity <${process.env.EMAIL_USER}>`,
        to: email,
        subject: 'Your SwachhCity OTP',
        html: `<h2>Your OTP is <b>${otp}</b></h2><p>Valid for 10 minutes.</p>`,
      });
    } catch { /* email optional */ }

    res.json({ success:true, message:'OTP sent to your email. (Demo: check server console)', otp_demo: otp });
  } catch(err) { next(err); }
};

/* ── VERIFY OTP ────────────────────────────────── */
exports.verifyOTP = async (req, res, next) => {
  try {
    const { email, otp } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase() }).select('+otp +otpExpiry');
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    if (!user.otp || user.otp !== String(otp))
      return res.status(400).json({ success:false, message:'Invalid OTP.' });
    if (user.otpExpiry < new Date())
      return res.status(400).json({ success:false, message:'OTP expired. Request a new one.' });

    user.isVerified = true;
    user.otp        = undefined;
    user.otpExpiry  = undefined;
    await user.save({ validateBeforeSave: false });

    sendToken(user, 200, res);
  } catch(err) { next(err); }
};

/* ── FORGOT PASSWORD — send OTP ────────────────── */
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase() }).select('+otp +otpExpiry');
    if (!user) return res.status(404).json({ success:false, message:'Email not registered.' });

    const otp = user.generateOTP();
    await user.save({ validateBeforeSave: false });
    console.log(`🔐 Password reset OTP for ${email}: ${otp}`);

    res.json({ success:true, message:'OTP sent for password reset. (Demo: check server console)', otp_demo: otp });
  } catch(err) { next(err); }
};

/* ── RESET PASSWORD ────────────────────────────── */
exports.resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;
    if (!email || !otp || !newPassword)
      return res.status(400).json({ success:false, message:'Email, OTP and new password required.' });

    const user = await User.findOne({ email: email.toLowerCase() }).select('+otp +otpExpiry +password');
    if (!user) return res.status(404).json({ success:false, message:'User not found.' });
    if (user.otp !== String(otp) || user.otpExpiry < new Date())
      return res.status(400).json({ success:false, message:'Invalid or expired OTP.' });

    user.password  = newPassword;
    user.otp       = undefined;
    user.otpExpiry = undefined;
    await user.save();

    sendToken(user, 200, res);
  } catch(err) { next(err); }
};

/* ── GET ME ────────────────────────────────────── */
exports.getMe = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).populate('vehicle', 'vehicleId status liveLocation routeName');
    res.json({ success:true, user });
  } catch(err) { next(err); }
};

/* ── UPDATE PROFILE ────────────────────────────── */
exports.updateProfile = async (req, res, next) => {
  try {
    const allowed = ['name','phone','city','ward','state','address','homeLocation','fcmToken'];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });

    if (req.file) updates.avatar = `/uploads/${req.file.filename}`;

    const user = await User.findByIdAndUpdate(req.user._id, updates, { new:true, runValidators:true });
    res.json({ success:true, user });
  } catch(err) { next(err); }
};

/* ── CHANGE PASSWORD ───────────────────────────── */
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id).select('+password');
    if (!(await user.comparePassword(currentPassword)))
      return res.status(400).json({ success:false, message:'Current password is incorrect.' });
    user.password = newPassword;
    await user.save();
    sendToken(user, 200, res);
  } catch(err) { next(err); }
};
