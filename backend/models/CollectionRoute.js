/* ============================================================
   MODEL: CollectionRoute  v2
   Optimized waste collection routes
   ============================================================ */
const mongoose = require('mongoose');

const pointSchema = new mongoose.Schema({
  area        : String,
  address     : String,
  coordinates : { type: [Number], default: [0,0] },  // [lng, lat]
  order       : Number,
  reportId    : { type: mongoose.Schema.Types.ObjectId, ref: 'Report' },
  isCompleted : { type: Boolean, default: false },
  completedAt : Date,
}, { _id: false });

const routeSchema = new mongoose.Schema({
  name       : { type: String, required: true, trim: true },
  routeLabel : String,
  city       : String,
  state      : String,
  ward       : String,

  collectionPoints : [pointSchema],

  totalDistance   : String,   // "18.4 km"
  estimatedTime   : String,   // "2h 10m"
  vehiclesAssigned: { type: Number, default: 1 },

  status: {
    type: String,
    enum: ['active','delayed','completed','inactive'],
    default: 'active'
  },

  vehicles : [{ type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' }],

  /* Optimization */
  isOptimized      : { type: Boolean, default: false },
  optimizedAt      : Date,
  optimizationAlgo : String,  // "dijkstra", "vrp", "genetic", "manual"
  polyline         : String,  // encoded polyline for map drawing
  optimizationSavings: {
    distanceKm : Number,
    timeMinutes: Number,
    fuelLiters : Number,
  },

  scheduledDate : Date,
  completedAt   : Date,
  isActive      : { type: Boolean, default: true },

}, { timestamps: true });

module.exports = mongoose.model('CollectionRoute', routeSchema);
