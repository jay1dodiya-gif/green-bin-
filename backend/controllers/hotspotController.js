/* ============================================================
   CONTROLLER: hotspotController.js  v2
   AI prediction + auto-detect from report clusters
   ============================================================ */
const Hotspot = require('../models/Hotspot');
const Report  = require('../models/Report');

exports.getHotspots = async (req, res, next) => {
  try {
    const { riskLevel, city, lat, lng, radius } = req.query;
    const f = { isActive:true };
    if (riskLevel) f.riskLevel = riskLevel;
    if (city)      f.city = new RegExp(city,'i');
    if (lat && lng && radius) {
      f.location = { $near:{ $geometry:{ type:'Point', coordinates:[+lng,+lat] }, $maxDistance:+radius*1000 } };
    }
    const hotspots = await Hotspot.find(f).sort({ riskLevel:-1, createdAt:-1 });
    res.json({ success:true, count:hotspots.length, hotspots });
  } catch(err) { next(err); }
};

exports.createHotspot = async (req, res, next) => {
  try {
    const h = await Hotspot.create(req.body);
    res.status(201).json({ success:true, hotspot:h });
  } catch(err) { next(err); }
};

exports.resolveHotspot = async (req, res, next) => {
  try {
    const h = await Hotspot.findByIdAndUpdate(
      req.params.id,
      { isActive:false, resolvedAt:new Date(), resolvedBy:req.user._id },
      { new:true }
    );
    if (!h) return res.status(404).json({ success:false, message:'Hotspot not found.' });
    res.json({ success:true, hotspot:h });
  } catch(err) { next(err); }
};

/* Auto-detect hotspots from complaint clusters */
exports.autoDetect = async (req, res, next) => {
  try {
    const { lat, lng, radius=10 } = req.query;
    if (!lat || !lng) return res.status(400).json({ success:false, message:'lat and lng required.' });

    const reports = await Report.find({
      status  : { $in:['pending','assigned','in_progress'] },
      location: { $near:{ $geometry:{ type:'Point', coordinates:[+lng,+lat] }, $maxDistance:+radius*1000 } },
    }).select('location wasteType priority');

    // Group by ~500m grid cells
    const grid = {};
    reports.forEach(r => {
      const [lng2, lat2] = r.location.coordinates;
      const key = `${Math.round(lat2*200)/200}_${Math.round(lng2*200)/200}`;
      if (!grid[key]) grid[key] = { count:0, lat:lat2, lng:lng2, ward:r.location.ward||r.location.city, highPriority:0 };
      grid[key].count++;
      if (r.priority === 'high' || r.priority === 'critical') grid[key].highPriority++;
    });

    const detected = Object.values(grid)
      .filter(g => g.count >= 2)
      .map(g => ({
        area        : g.ward || `${g.lat.toFixed(3)}, ${g.lng.toFixed(3)}`,
        reportCount : g.count,
        riskLevel   : g.count >= 5 || g.highPriority >= 2 ? 'high' : g.count >= 3 ? 'medium' : 'low',
        coordinates : [g.lng, g.lat],
        highPriority: g.highPriority,
      }));

    res.json({ success:true, detected, total:detected.length });
  } catch(err) { next(err); }
};

/* AI Waste Prediction (rule-based for demo) */
exports.predict = async (req, res, next) => {
  try {
    const { city } = req.query;

    // Aggregate complaints per ward/area
    const pipeline = [
      { $match: { 'location.city': city ? new RegExp(city,'i') : /.*/ } },
      { $group: {
        _id         : '$location.ward',
        totalReports: { $sum:1 },
        pending     : { $sum: { $cond:[{ $eq:['$status','pending'] },1,0] } },
        highPriority: { $sum: { $cond:[{ $in:['$priority',['high','critical']] },1,0] } },
        avgLng      : { $avg:{ $arrayElemAt:['$location.coordinates',0] } },
        avgLat      : { $avg:{ $arrayElemAt:['$location.coordinates',1] } },
      }},
      { $sort: { totalReports:-1 } },
    ];
    const wards = await Report.aggregate(pipeline);

    const predictions = wards.map(w => {
      const score = Math.min(100, (w.totalReports * 5) + (w.pending * 10) + (w.highPriority * 15));
      return {
        ward        : w._id || 'Unknown Area',
        riskLevel   : score >= 70 ? 'high' : score >= 40 ? 'medium' : 'low',
        score,
        totalReports: w.totalReports,
        pendingReports: w.pending,
        estimatedWaste: `${(w.totalReports * 0.3).toFixed(1)} tons`,
        coordinates   : w.avgLng && w.avgLat ? [w.avgLng, w.avgLat] : null,
        recommendation: score >= 70 ? 'Deploy extra vehicles immediately' : score >= 40 ? 'Increase collection frequency' : 'Maintain current schedule',
      };
    });

    res.json({ success:true, predictions, city:city||'All' });
  } catch(err) { next(err); }
};
