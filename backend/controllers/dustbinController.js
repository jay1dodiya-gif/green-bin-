/* ============================================================
   CONTROLLER: dustbinController.js
   Smart IoT Dustbin management + simulated sensor data
   ============================================================ */
const Dustbin      = require('../models/Dustbin');
const Notification = require('../models/Notification');
const User         = require('../models/User');
const { emitToAdmins } = require('../utils/socket');

exports.getDustbins = async (req, res, next) => {
  try {
    const { ward, city, status, needsCollection, lat, lng, radius } = req.query;
    const f = { isActive:true };
    if (ward)   f.ward = new RegExp(ward,'i');
    if (city)   f.city = new RegExp(city,'i');
    if (status) f.status = status;
    if (needsCollection === 'true') f.needsCollection = true;
    if (lat && lng && radius) {
      f.location = { $near:{ $geometry:{ type:'Point', coordinates:[+lng,+lat] }, $maxDistance:+radius*1000 } };
    }
    const dustbins = await Dustbin.find(f).sort({ fillLevel:-1 });
    res.json({ success:true, count:dustbins.length, dustbins });
  } catch(err) { next(err); }
};

exports.getStats = async (req, res, next) => {
  try {
    const [total, full, filling, normal, offline] = await Promise.all([
      Dustbin.countDocuments({ isActive:true }),
      Dustbin.countDocuments({ isActive:true, status:{ $in:['full','overflow'] } }),
      Dustbin.countDocuments({ isActive:true, status:'filling' }),
      Dustbin.countDocuments({ isActive:true, status:'normal' }),
      Dustbin.countDocuments({ isActive:true, status:'offline' }),
    ]);
    const needsCollection = await Dustbin.countDocuments({ isActive:true, needsCollection:true });
    res.json({ success:true, stats:{ total, full, filling, normal, offline, needsCollection } });
  } catch(err) { next(err); }
};

exports.createDustbin = async (req, res, next) => {
  try {
    const d = await Dustbin.create(req.body);
    res.status(201).json({ success:true, dustbin:d });
  } catch(err) { next(err); }
};

/* Sensor update — called by IoT device / simulation */
exports.updateSensor = async (req, res, next) => {
  try {
    const { fillLevel, weightKg, temperature, batteryLevel } = req.body;
    const dustbin = await Dustbin.findById(req.params.id);
    if (!dustbin) return res.status(404).json({ success:false, message:'Dustbin not found.' });

    if (fillLevel  != null) dustbin.fillLevel  = +fillLevel;
    if (weightKg   != null) dustbin.weightKg   = +weightKg;
    if (temperature != null) dustbin.temperature = +temperature;
    if (batteryLevel != null) dustbin.batteryLevel = +batteryLevel;
    dustbin.isOnFire  = temperature > 55;
    dustbin.lastUpdated = new Date();
    await dustbin.save(); // pre-save updates status

    // Alert if full or on fire
    if (dustbin.needsCollection || dustbin.isOnFire) {
      emitToAdmins('dustbin_alert', {
        dustbinId : dustbin._id,
        dustbinNo : dustbin.dustbinId,
        fillLevel : dustbin.fillLevel,
        status    : dustbin.status,
        isOnFire  : dustbin.isOnFire,
        address   : dustbin.address,
        ward      : dustbin.ward,
      });
    }

    res.json({ success:true, dustbin });
  } catch(err) { next(err); }
};

/* Mark dustbin as collected */
exports.markCollected = async (req, res, next) => {
  try {
    const d = await Dustbin.findByIdAndUpdate(req.params.id, {
      fillLevel:0, weightKg:0, status:'normal', needsCollection:false, lastCollectedAt:new Date()
    }, { new:true });
    if (!d) return res.status(404).json({ success:false, message:'Dustbin not found.' });
    res.json({ success:true, dustbin:d });
  } catch(err) { next(err); }
};

/* Simulate IoT data for demo */
exports.simulateSensors = async (req, res, next) => {
  try {
    const dustbins = await Dustbin.find({ isActive:true });
    let updated = 0;
    for (const d of dustbins) {
      const delta = Math.floor(Math.random() * 8);
      d.fillLevel = Math.min(100, d.fillLevel + delta);
      d.weightKg  = +(d.fillLevel * 0.5).toFixed(1);
      d.lastUpdated = new Date();
      await d.save();
      updated++;
    }
    res.json({ success:true, message:`Simulated sensor data for ${updated} dustbins.` });
  } catch(err) { next(err); }
};
