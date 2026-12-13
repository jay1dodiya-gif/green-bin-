/* ============================================================
   MODEL: Dustbin (Smart IoT Dustbin)
   Simulated IoT data for SIH demo
   ============================================================ */
const mongoose = require('mongoose');

const dustbinSchema = new mongoose.Schema({
  dustbinId  : { type: String, required: true, unique: true },
  ward       : { type: String, required: true },
  city       : String,
  state      : String,
  address    : String,

  location: {
    type        : { type: String, enum: ['Point'], default: 'Point' },
    coordinates : { type: [Number], default: [0,0] },  // [lng, lat]
  },

  /* Sensor data */
  fillLevel    : { type: Number, default: 0, min: 0, max: 100 },  // %
  weightKg     : { type: Number, default: 0 },
  temperature  : Number,  // °C (fire detection)
  isOnFire     : { type: Boolean, default: false },
  batteryLevel : { type: Number, default: 100 },  // % (sensor battery)

  /* Status */
  status: {
    type: String,
    enum: ['normal','filling','full','overflow','maintenance','offline'],
    default: 'normal'
  },

  /* Auto collection request */
  needsCollection  : { type: Boolean, default: false },
  lastCollectedAt  : Date,
  lastUpdated      : { type: Date, default: Date.now },

  isActive : { type: Boolean, default: true },

}, { timestamps: true });

dustbinSchema.index({ location: '2dsphere' });

/* Auto update status based on fill level */
dustbinSchema.pre('save', function(next) {
  if      (this.fillLevel >= 100) this.status = 'overflow';
  else if (this.fillLevel >= 85)  { this.status = 'full'; this.needsCollection = true; }
  else if (this.fillLevel >= 60)  this.status = 'filling';
  else                             this.status = 'normal';
  if (this.isOnFire) this.status = 'maintenance';
  next();
});

module.exports = mongoose.model('Dustbin', dustbinSchema);
