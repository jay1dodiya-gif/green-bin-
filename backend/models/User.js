/* ============================================================
   MODEL: User
   Roles: citizen | driver | supervisor | admin
   No hardcoded data — everything comes from registration
   ============================================================ */
const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: {
    type: String, required: [true,'Name is required'], trim: true, maxlength: 80
  },
  email: {
    type: String, required: [true,'Email is required'],
    unique: true, lowercase: true, trim: true,
    match: [/^\S+@\S+\.\S+$/, 'Invalid email']
  },
  password: {
    type: String, required: [true,'Password required'], minlength: 6, select: false
  },
  phone: {
    type: String, trim: true,
    validate: {
      validator: v => !v || /^[6-9]\d{9}$/.test(v.replace(/\D/g,'')),
      message: 'Enter valid 10-digit Indian mobile number'
    }
  },
  role: {
    type: String,
    enum: ['citizen','driver','supervisor','admin'],
    default: 'citizen'
  },

  /* Profile */
  avatar       : { type: String, default: '' },
  city         : { type: String, trim: true, default: '' },
  ward         : { type: String, trim: true, default: '' },
  state        : { type: String, trim: true, default: '' },
  address      : { type: String, trim: true, default: '' },
  homeLocation : { lat: Number, lng: Number },

  /* Citizen stats */
  civicPoints  : { type: Number, default: 0 },
  totalReports : { type: Number, default: 0 },
  resolvedReports: { type: Number, default: 0 },

  /* Driver link */
  vehicle      : { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
  dutyStatus   : { type: String, enum: ['off','on','break'], default: 'off' },

  /* OTP for login/register */
  otp          : { type: String, select: false },
  otpExpiry    : { type: Date,   select: false },

  /* Account */
  isActive     : { type: Boolean, default: true },
  isVerified   : { type: Boolean, default: false },
  lastLogin    : Date,

  /* Push notifications token */
  fcmToken     : { type: String, default: '' },

}, { timestamps: true });

/* Hash password */
userSchema.pre('save', async function(next) {
  if (this.phone) this.phone = this.phone.replace(/\D/g,'').slice(0,10);
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = function(input) {
  return bcrypt.compare(input, this.password);
};

userSchema.methods.generateOTP = function() {
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  this.otp      = otp;
  this.otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 min
  return otp;
};

module.exports = mongoose.model('User', userSchema);
