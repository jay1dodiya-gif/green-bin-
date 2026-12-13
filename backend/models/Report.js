/* ============================================================
   MODEL: Report  v2
   Full lifecycle: pending → verified → assigned → in_progress
                   → vehicle_dispatched → collected → closed
   ============================================================ */
const mongoose = require('mongoose');

/* Status timeline entry */
const timelineSchema = new mongoose.Schema({
  status    : String,
  changedAt : { type: Date, default: Date.now },
  changedBy : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  note      : String,
}, { _id: false });

const reportSchema = new mongoose.Schema({

  /* Auto-generated complaint ID */
  reportId    : { type: String, unique: true },

  /* Who reported */
  reportedBy  : { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  /* What */
  wasteType   : {
    type: String, required: true,
    enum: ['organic','plastic','paper','metal','construction','hazardous',
           'e-waste','dead_animal','sewage','other']
  },
  description : { type: String, required: true, trim: true, maxlength: 1000 },
  priority    : { type: String, enum: ['low','medium','high','critical'], default: 'medium' },

  /* Images — before and after */
  images: [{
    url      : String,
    filename : String,
    type     : { type: String, enum: ['before','after','ai_analysis'], default: 'before' },
    uploadedAt: { type: Date, default: Date.now }
  }],

  /* AI detection result */
  aiDetection: {
    detected   : Boolean,
    wasteType  : String,
    severity   : String,
    confidence : Number,
    rawResult  : mongoose.Schema.Types.Mixed
  },

  /* Where */
  location: {
    type        : { type: String, enum: ['Point'], default: 'Point' },
    coordinates : { type: [Number], required: true },  // [lng, lat]
    address     : String,
    city        : String,
    state       : String,
    ward        : String,
    landmark    : String,
  },

  /* Lifecycle */
  status: {
    type: String,
    enum: ['pending','verified','assigned','in_progress',
           'vehicle_dispatched','collected','closed','rejected'],
    default: 'pending'
  },
  timeline   : [timelineSchema],

  /* Assignment */
  assignedVehicle : { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
  assignedDriver  : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  assignedAt      : Date,

  /* Resolution */
  resolvedAt  : Date,
  resolvedBy  : { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  remarks     : String,

  /* Collection proof */
  collectionProof: {
    beforePhoto : String,
    afterPhoto  : String,
    wasteKg     : Number,
    collectedAt : Date,
    driverNote  : String,
  },

  /* Feedback from citizen */
  feedback: {
    rating  : { type: Number, min: 1, max: 5 },
    comment : String,
    givenAt : Date,
  },

  /* Flags */
  isDuplicate   : { type: Boolean, default: false },
  duplicateOf   : { type: mongoose.Schema.Types.ObjectId, ref: 'Report' },
  isEmergency   : { type: Boolean, default: false },

}, { timestamps: true });

reportSchema.index({ location: '2dsphere' });
reportSchema.index({ status: 1, createdAt: -1 });
reportSchema.index({ reportedBy: 1, createdAt: -1 });

/* Auto reportId */
reportSchema.pre('save', async function(next) {
  if (!this.reportId) {
    const y = new Date().getFullYear();
    const c = await mongoose.model('Report').countDocuments();
    this.reportId = `SWM-${y}-${String(c + 1).padStart(6,'0')}`;
  }
  next();
});

module.exports = mongoose.model('Report', reportSchema);
