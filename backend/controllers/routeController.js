/* ============================================================
   CONTROLLER: routeController.js  v2
   Route management + Nearest-Neighbour optimization
   ============================================================ */
const CollectionRoute = require('../models/CollectionRoute');
const Report          = require('../models/Report');

exports.getRoutes = async (req, res, next) => {
  try {
    const { city, status } = req.query;
    const f = { isActive:true };
    if (city)   f.city   = new RegExp(city,'i');
    if (status) f.status = status;
    const routes = await CollectionRoute.find(f).populate('vehicles','vehicleId status liveLocation');
    res.json({ success:true, count:routes.length, routes });
  } catch(err) { next(err); }
};

exports.getRoute = async (req, res, next) => {
  try {
    const r = await CollectionRoute.findById(req.params.id)
      .populate('vehicles','vehicleId status driverName liveLocation');
    if (!r) return res.status(404).json({ success:false, message:'Route not found.' });
    res.json({ success:true, route:r });
  } catch(err) { next(err); }
};

exports.createRoute = async (req, res, next) => {
  try {
    const r = await CollectionRoute.create(req.body);
    res.status(201).json({ success:true, route:r });
  } catch(err) { next(err); }
};

exports.updateStatus = async (req, res, next) => {
  try {
    const r = await CollectionRoute.findByIdAndUpdate(req.params.id, { status:req.body.status }, { new:true });
    if (!r) return res.status(404).json({ success:false, message:'Route not found.' });
    res.json({ success:true, route:r });
  } catch(err) { next(err); }
};

/* ── Nearest-Neighbour Route Optimization ── */
exports.optimizeRoute = async (req, res, next) => {
  try {
    const route = await CollectionRoute.findById(req.params.id);
    if (!route) return res.status(404).json({ success:false, message:'Route not found.' });

    const pts = route.collectionPoints.filter(p => p.coordinates && p.coordinates.length === 2);
    if (pts.length < 2) {
      route.isOptimized = true; route.optimizedAt = new Date(); route.optimizationAlgo = 'none';
      await route.save();
      return res.json({ success:true, message:'Not enough points to optimize.', route });
    }

    // Nearest-Neighbour heuristic starting from first point
    const dist = (a, b) => Math.sqrt(Math.pow(a[0]-b[0],2) + Math.pow(a[1]-b[1],2));
    const remaining = [...pts];
    const ordered   = [remaining.shift()];
    while (remaining.length) {
      const last = ordered[ordered.length-1];
      let minD = Infinity, minI = 0;
      remaining.forEach((p,i) => { const d=dist(last.coordinates, p.coordinates); if(d<minD){minD=d;minI=i;} });
      ordered.push(remaining.splice(minI,1)[0]);
    }

    // Estimate distance (in degrees, for demo)
    let totalDegDist = 0;
    for (let i=1;i<ordered.length;i++)
      totalDegDist += dist(ordered[i-1].coordinates, ordered[i].coordinates);
    const approxKm = (totalDegDist * 111).toFixed(1);
    const approxMin= Math.round((totalDegDist * 111) * 3); // ~3 min/km

    route.collectionPoints  = ordered.map((p,i) => ({ ...p, order:i+1 }));
    route.isOptimized       = true;
    route.optimizedAt       = new Date();
    route.optimizationAlgo  = 'nearest_neighbour';
    route.totalDistance     = `${approxKm} km`;
    route.estimatedTime     = `${Math.floor(approxMin/60)}h ${approxMin%60}m`;
    await route.save();

    res.json({
      success: true,
      message : `Route optimized using Nearest-Neighbour algorithm. Est. distance: ${approxKm} km`,
      route,
    });
  } catch(err) { next(err); }
};

/* Auto-build route from pending reports */
exports.buildFromReports = async (req, res, next) => {
  try {
    const { city, ward, vehicleId } = req.body;
    const f = { status:'pending' };
    if (city) f['location.city'] = new RegExp(city,'i');
    if (ward) f['location.ward'] = new RegExp(ward,'i');

    const reports = await Report.find(f).sort({ priority:-1 }).limit(20);
    if (!reports.length)
      return res.status(400).json({ success:false, message:'No pending reports found.' });

    const pts = reports.map((r,i) => ({
      area       : r.location.address || r.location.ward || r.location.city,
      address    : r.location.address,
      coordinates: r.location.coordinates,
      order      : i+1,
      reportId   : r._id,
    }));

    const route = await CollectionRoute.create({
      name             : `Auto Route - ${new Date().toLocaleDateString('en-IN')}`,
      routeLabel       : `Auto-generated route for ${city||ward||'selected area'}`,
      city, state: req.body.state,
      collectionPoints : pts,
      status           : 'active',
      vehiclesAssigned : 1,
    });

    res.status(201).json({ success:true, route, pointCount: pts.length });
  } catch(err) { next(err); }
};
