/* ============================================================
   MODEL: Feedback
   Citizen rates service after complaint resolution
   ============================================================ */
const mongoose = require('mongoose');

const feedbackSchema = new mongoose.Schema({
  report     : { type: mongoose.Schema.Types.ObjectId, ref: 'Report', required: true, unique: true },
  citizen    : { type: mongoose.Schema.Types.ObjectId, ref: 'User',   required: true },
  driver     : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  vehicle    : { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },

  rating     : { type: Number, required: true, min: 1, max: 5 },
  comment    : { type: String, trim: true, maxlength: 500 },

  /* Category ratings */
  speedRating   : { type: Number, min: 1, max: 5 },
  cleanlinessRating: { type: Number, min: 1, max: 5 },
  staffBehavior : { type: Number, min: 1, max: 5 },

  wouldRecommend: { type: Boolean },
}, { timestamps: true });

module.exports = mongoose.model('Feedback', feedbackSchema);
