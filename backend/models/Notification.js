/* ============================================================
   MODEL: Notification
   Sent to citizens and drivers
   ============================================================ */
const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient  : { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: {
    type: String,
    enum: [
      'report_received','report_verified','vehicle_assigned',
      'report_inprogress','vehicle_dispatched','vehicle_nearby','waste_collected',
      'report_closed','report_rejected',
      'hotspot_alert','emergency_alert',
      'points_earned','feedback_reminder',
      'system'
    ],
    required: true,
  },
  title     : { type: String, required: true },
  message   : { type: String, required: true },
  data      : { type: mongoose.Schema.Types.Mixed, default: {} }, // extra payload
  isRead    : { type: Boolean, default: false },
  readAt    : Date,
  icon      : { type: String, default: 'bell' },
  priority  : { type: String, enum: ['low','normal','high'], default: 'normal' },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
