/* ============================================================
   CONTROLLER: vehicleController.js  v2
   CRUD + live location update via socket
   ============================================================ */
const Vehicle = require('../models/Vehicle');
const User    = require('../models/User');
const { emitToAll } = require('../utils/socket');

exports.getVehicles = async (req, res, next) => {
  try {
    const { city, status, lat, lng, radius } = req.query;
    const f = { isActive:true };
    if (city)   f.city = new RegExp(city,'i');
    if (status) f.status = status;
    if (lat && lng && radius) {
      f.liveLocation = { $near:{ $geometry:{ type:'Point', coordinates:[+lng,+lat] }, $maxDistance:+radius*1000 } };
    }
    const vehicles = await Vehicle.find(f)
      .populate('assignedDriver','name phone dutyStatus')
      .populate('assignedRoute','name routeLabel status')
      .sort({ status:1 });
    res.json({ success:true, count:vehicles.length, vehicles });
  } catch(err) { next(err); }
};

exports.getStats = async (req, res, next) => {
  try {
    const [total, active, delayed, offline, maintenance] = await Promise.all([
      Vehicle.countDocuments({ isActive:true }),
      Vehicle.countDocuments({ isActive:true, status:'active' }),
      Vehicle.countDocuments({ isActive:true, status:'delayed' }),
      Vehicle.countDocuments({ isActive:true, status:'offline' }),
      Vehicle.countDocuments({ isActive:true, status:'maintenance' }),
    ]);
    res.json({ success:true, stats:{ total, active, delayed, offline, maintenance } });
  } catch(err) { next(err); }
};

exports.getVehicle = async (req, res, next) => {
  try {
    const v = await Vehicle.findById(req.params.id)
      .populate('assignedDriver','name phone dutyStatus')
      .populate('assignedRoute');
    if (!v) return res.status(404).json({ success:false, message:'Vehicle not found.' });
    res.json({ success:true, vehicle:v });
  } catch(err) { next(err); }
};

exports.createVehicle = async (req, res, next) => {
  try {
    const { vehicleNumber, vehicleId: rawId, vehicleType, type, driverName, driverPhone,
            city, state, stateCode, capacity, capacityKg, status, routeName } = req.body;
    const id = (rawId || vehicleNumber || '').trim().toUpperCase();
    if (!id) return res.status(400).json({ success:false, message:'Vehicle ID required.' });
    if (await Vehicle.findOne({ vehicleId:id }))
      return res.status(400).json({ success:false, message:`Vehicle ${id} already exists.` });

    const vehicle = await Vehicle.create({
      vehicleId   : id,
      type        : vehicleType || type || 'compactor',
      capacityKg  : capacityKg || capacity || 5000,
      status      : status || 'active',
      driverName  : driverName || '',
      driverPhone : driverPhone || '',
      city, state, stateCode: stateCode||'',
      routeName   : routeName || '',
      liveLocation: { type:'Point', coordinates:[0,0] },
    });
    res.status(201).json({ success:true, vehicle });
  } catch(err) { next(err); }
};

/* Called by driver app to push live GPS */
exports.updateLocation = async (req, res, next) => {
  try {
    const { lat, lng, address, speed, heading, accuracy } = req.body;
    if (lat == null || lng == null)
      return res.status(400).json({ success:false, message:'lat and lng required.' });

    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      { 'liveLocation.coordinates':[+lng,+lat], 'liveLocation.address':address||'',
        'liveLocation.speed':speed||0, 'liveLocation.heading':heading||0,
        'liveLocation.accuracy':accuracy, 'liveLocation.lastUpdated':new Date() },
      { new:true }
    );
    if (!vehicle) return res.status(404).json({ success:false, message:'Vehicle not found.' });

    // Broadcast to all connected clients (admin map, citizen tracking)
    emitToAll('vehicle_location', {
      vehicleId : vehicle._id,
      vehicleNo : vehicle.vehicleId,
      lat:+lat, lng:+lng,
      address   : address||'',
      speed     : speed||0,
      status    : vehicle.status,
      timestamp : new Date(),
    });

    res.json({ success:true, vehicle });
  } catch(err) { next(err); }
};

exports.updateStatus = async (req, res, next) => {
  try {
    const v = await Vehicle.findByIdAndUpdate(req.params.id, { status:req.body.status }, { new:true, runValidators:true });
    if (!v) return res.status(404).json({ success:false, message:'Vehicle not found.' });
    emitToAll('vehicle_status_changed', { vehicleId:v._id, status:v.status });
    res.json({ success:true, vehicle:v });
  } catch(err) { next(err); }
};

exports.deleteVehicle = async (req, res, next) => {
  try {
    const v = await Vehicle.findByIdAndUpdate(req.params.id, { isActive:false }, { new:true });
    if (!v) return res.status(404).json({ success:false, message:'Vehicle not found.' });
    res.json({ success:true, message:'Vehicle deactivated.' });
  } catch(err) { next(err); }
};

/* Assign driver to vehicle */
exports.assignDriver = async (req, res, next) => {
  try {
    const { driverId } = req.body;
    const driver = await User.findById(driverId);
    if (!driver || driver.role !== 'driver')
      return res.status(400).json({ success:false, message:'Driver not found.' });
    const vehicle = await Vehicle.findByIdAndUpdate(
      req.params.id,
      { assignedDriver:driverId, driverName:driver.name, driverPhone:driver.phone||'' },
      { new:true }
    );
    await User.findByIdAndUpdate(driverId, { vehicle: vehicle._id });
    res.json({ success:true, vehicle });
  } catch(err) { next(err); }
};
