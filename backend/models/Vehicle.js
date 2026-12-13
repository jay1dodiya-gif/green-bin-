/* ============================================================
   MODEL: Vehicle  v2
   ============================================================ */
const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema({
  vehicleId   : { type: String, required: true, unique: true, uppercase: true, trim: true },
  type        : { type: String, enum: ['compactor','tipper','dumper','mini_truck'], default: 'compactor' },
  capacityKg  : { type: Number, default: 5000 },

  status: {
    type: String,
    enum: ['active','delayed','offline','maintenance'],
    default: 'active'
  },

  /* Live GPS — updated by driver app via socket */
  liveLocation: {
    type        : { type: String, enum: ['Point'], default: 'Point' },
    coordinates : { type: [Number], default: [0,0] },  // [lng, lat]
    address     : { type: String, default: '' },
    speed       : { type: Number, default: 0 },        // km/h
    heading     : { type: Number, default: 0 },        // degrees
    accuracy    : Number,
    lastUpdated : { type: Date, default: Date.now },
  },

  /* Assigned */
  assignedDriver : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignedRoute  : { type: mongoose.Schema.Types.ObjectId, ref: 'CollectionRoute' },
  routeName      : { type: String, default: '' },

  /* Driver info (denormalized for quick access) */
  driverName  : { type: String, default: '' },
  driverPhone : { type: String, default: '' },

  /* Today stats */
  todayStats: {
    distanceKm    : { type: Number, default: 0 },
    wasteKg       : { type: Number, default: 0 },
    tripsCompleted: { type: Number, default: 0 },
    lastReset     : Date,
  },

  city      : { type: String, default: '' },
  state     : { type: String, default: '' },
  stateCode : { type: String, default: '' },
  isActive  : { type: Boolean, default: true },

}, { timestamps: true });

vehicleSchema.index({ liveLocation: '2dsphere' });

module.exports = mongoose.model('Vehicle', vehicleSchema);
