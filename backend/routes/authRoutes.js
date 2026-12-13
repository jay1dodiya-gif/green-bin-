const r = require('express').Router();
const c = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const upload = require('../middleware/upload');

r.post('/register',         c.register);
r.post('/login',            c.login);
r.post('/send-otp',         c.sendOTP);
r.post('/verify-otp',       c.verifyOTP);
r.post('/forgot-password',  c.forgotPassword);
r.post('/reset-password',   c.resetPassword);
r.get ('/me',               protect, c.getMe);
r.put ('/update-profile',   protect, upload.single('avatar'), c.updateProfile);
r.put ('/change-password',  protect, c.changePassword);
module.exports = r;
