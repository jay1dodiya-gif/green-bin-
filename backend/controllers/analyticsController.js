/* ============================================================
   CONTROLLER: analyticsController.js
   Dashboard analytics, charts data, reports export
   ============================================================ */
const Report  = require('../models/Report');
const Vehicle = require('../models/Vehicle');
const User    = require('../models/User');
const Hotspot = require('../models/Hotspot');
const Dustbin = require('../models/Dustbin');

/* GET /api/analytics/overview */
exports.getOverview = async (req, res, next) => {
  try {
    const { city } = req.query;
    const m = city ? { 'location.city': new RegExp(city,'i') } : {};

    const [
      totalReports, pending, inProgress, resolved, critical,
      totalVehicles, activeVehicles,
      totalCitizens, activeHotspots, totalDustbins, dustbinsNeedCollection
    ] = await Promise.all([
      Report.countDocuments(m),
      Report.countDocuments({ ...m, status:'pending' }),
      Report.countDocuments({ ...m, status:{ $in:['assigned','in_progress','vehicle_dispatched'] } }),
      Report.countDocuments({ ...m, status:{ $in:['collected','closed'] } }),
      Report.countDocuments({ ...m, priority:'critical' }),
      Vehicle.countDocuments({ isActive:true }),
      Vehicle.countDocuments({ isActive:true, status:'active' }),
      User.countDocuments({ role:'citizen', isActive:true }),
      Hotspot.countDocuments({ isActive:true }),
      Dustbin.countDocuments({ isActive:true }),
      Dustbin.countDocuments({ isActive:true, needsCollection:true }),
    ]);

    // Resolution rate
    const resolutionRate = totalReports > 0 ? Math.round((resolved/totalReports)*100) : 0;

    res.json({ success:true, overview:{
      totalReports, pending, inProgress, resolved, critical, resolutionRate,
      totalVehicles, activeVehicles,
      totalCitizens, activeHotspots,
      totalDustbins, dustbinsNeedCollection,
    }});
  } catch(err) { next(err); }
};

/* GET /api/analytics/daily — last N days */
exports.getDaily = async (req, res, next) => {
  try {
    const days = parseInt(req.query.days)||7;
    const city = req.query.city;
    const m = city ? { 'location.city': new RegExp(city,'i') } : {};

    const data = await Promise.all(Array.from({length:days},(_,i)=>{
      const d   = new Date(); d.setDate(d.getDate()-i);
      const s   = new Date(d); s.setHours(0,0,0,0);
      const e   = new Date(d); e.setHours(23,59,59,999);
      return Report.countDocuments({ ...m, createdAt:{ $gte:s, $lte:e } })
        .then(c => ({ date:s.toISOString().slice(0,10), day:s.toLocaleDateString('en-IN',{weekday:'short'}), count:c }));
    }));

    res.json({ success:true, daily: data.reverse() });
  } catch(err) { next(err); }
};

/* GET /api/analytics/waste-types */
exports.getWasteTypes = async (req, res, next) => {
  try {
    const city = req.query.city;
    const m = city ? { 'location.city': new RegExp(city,'i') } : {};
    const agg = await Report.aggregate([
      { $match: m },
      { $group: { _id:'$wasteType', count:{ $sum:1 } } },
      { $sort: { count:-1 } },
    ]);
    res.json({ success:true, wasteTypes: agg.map(a=>({ type:a._id, count:a.count })) });
  } catch(err) { next(err); }
};

/* GET /api/analytics/area-wise */
exports.getAreaWise = async (req, res, next) => {
  try {
    const city = req.query.city;
    const m = city ? { 'location.city': new RegExp(city,'i') } : {};
    const agg = await Report.aggregate([
      { $match: m },
      { $group: {
        _id     : { ward:'$location.ward', city:'$location.city' },
        total   : { $sum:1 },
        resolved: { $sum:{ $cond:[{ $in:['$status',['collected','closed']] },1,0] } },
        pending : { $sum:{ $cond:[{ $eq:['$status','pending'] },1,0] } },
        highPri : { $sum:{ $cond:[{ $in:['$priority',['high','critical']] },1,0] } },
      }},
      { $sort: { total:-1 } },
      { $limit: 20 },
    ]);
    res.json({ success:true, areas: agg.map(a=>({
      ward:a._id.ward||'Unknown', city:a._id.city||'',
      total:a.total, resolved:a.resolved, pending:a.pending, highPriority:a.highPri,
      resolutionRate: a.total>0?Math.round((a.resolved/a.total)*100):0,
    }))});
  } catch(err) { next(err); }
};

/* GET /api/analytics/vehicle-performance */
exports.getVehiclePerformance = async (req, res, next) => {
  try {
    const vehicles = await Vehicle.find({ isActive:true }).select('vehicleId status todayStats driverName');
    res.json({ success:true, vehicles: vehicles.map(v=>({
      vehicleId   : v.vehicleId,
      driverName  : v.driverName,
      status      : v.status,
      distanceKm  : v.todayStats?.distanceKm || 0,
      wasteKg     : v.todayStats?.wasteKg    || 0,
      tripsCompleted: v.todayStats?.tripsCompleted || 0,
    }))});
  } catch(err) { next(err); }
};

/* GET /api/analytics/leaderboard */
exports.getLeaderboard = async (req, res, next) => {
  try {
    const citizens = await User.find({ role:'citizen', isActive:true })
      .select('name city ward civicPoints totalReports resolvedReports')
      .sort({ civicPoints:-1 })
      .limit(20);
    res.json({ success:true, leaderboard: citizens.map((c,i)=>({
      rank: i+1, name:c.name, city:c.city, ward:c.ward,
      civicPoints:c.civicPoints, totalReports:c.totalReports, resolvedReports:c.resolvedReports,
    }))});
  } catch(err) { next(err); }
};
