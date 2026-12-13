/* ============================================================
   MODEL: Ward / Area Management
   City divided into wards for admin management
   ============================================================ */
const mongoose = require('mongoose');

const wardSchema = new mongoose.Schema({
  wardId     : { type: String, required: true, unique: true },
  wardNumber : { type: String, required: true },
  name       : { type: String, required: true, trim: true },
  city       : { type: String, required: true },
  state      : { type: String, required: true },

  /* Boundaries (polygon for map) */
  boundary: {
    type        : { type: String, enum: ['Polygon'], default: 'Polygon' },
    coordinates : { type: [[[Number]]], default: [] },  // GeoJSON Polygon
  },

  /* Supervisor in charge */
  supervisor : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

  /* Stats (updated periodically) */
  stats: {
    totalComplaints   : { type: Number, default: 0 },
    pendingComplaints : { type: Number, default: 0 },
    resolvedComplaints: { type: Number, default: 0 },
    totalDustbins     : { type: Number, default: 0 },
    activeVehicles    : { type: Number, default: 0 },
    avgResponseHours  : { type: Number, default: 0 },
    lastUpdated       : Date,
  },

  riskLevel  : { type: String, enum: ['low','medium','high','critical'], default: 'low' },
  population : { type: Number, default: 0 },
  areaKmSq   : { type: Number, default: 0 },
  isActive   : { type: Boolean, default: true },

}, { timestamps: true });

module.exports = mongoose.model('Ward', wardSchema);
