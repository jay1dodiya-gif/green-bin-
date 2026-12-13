/* ============================================================
   CONTROLLER: driverController.js
   Driver-specific actions: duty, route, collection
   ============================================================ */
const User         = require('../models/User');
const Vehicle      = require('../models/Vehicle');
const Report       = require('../models/Report');
const CollectionRoute = require('../models/CollectionRoute');
const Notification = require('../models/Notification');
const { emitToAll, emitToAdmins, emitToUser } = require('../utils/socket');

/* GET /api/driver/dashboard */
exports.getDashboard = async (req, res, next) => {
  try {
    const driver = await User.findById(req.user._id)
      .populate('vehicle','vehicleId status liveLocation routeName assignedRoute capacityKg');

    const vehicle = driver.vehicle;
    let route = null;
    let pendingTasks = [];

    if (vehicle && vehicle.assignedRoute) {
      route = await CollectionRoute.findById(vehicle.assignedRoute)
        .populate('vehicles','vehicleId status');
    }

    // Assigned reports for today
    if (vehicle) {
      pendingTasks = await Report.find({
        assignedVehicle : vehicle._id,
        status          : { $in:['assigned','vehicle_dispatched','in_progress'] },
      }).select('reportId status priority location wasteType description images');
    }

    res.json({
      success : true,
      driver  : { name:driver.name, dutyStatus:driver.dutyStatus },
      vehicle,
      route,
      pendingTasks,
      taskStats: {
        total    : pendingTasks.length,
        pending  : pendingTasks.filter(t=>t.status==='assigned').length,
        ongoing  : pendingTasks.filter(t=>t.status==='in_progress').length,
      }
    });
  } catch(err) { next(err); }
};

/* PATCH /api/driver/duty */
exports.toggleDuty = async (req, res, next) => {
  try {
    const { dutyStatus, lat, lng } = req.body;
    if (!['on','off','break'].includes(dutyStatus))
      return res.status(400).json({ success:false, message:'dutyStatus must be on|off|break' });

    const driver = await User.findByIdAndUpdate(req.user._id, { dutyStatus }, { new:true });

    // Update vehicle status
    if (driver.vehicle) {
      const vStatus = dutyStatus === 'on' ? 'active' : dutyStatus === 'break' ? 'delayed' : 'offline';
      await Vehicle.findByIdAndUpdate(driver.vehicle, { status:vStatus });
      if (lat && lng) {
        await Vehicle.findByIdAndUpdate(driver.vehicle, {
          'liveLocation.coordinates':[+lng,+lat],
          'liveLocation.lastUpdated':new Date(),
        });
      }
      emitToAdmins('driver_duty_changed', { driverId:driver._id, vehicleId:driver.vehicle, dutyStatus });
    }
    res.json({ success:true, dutyStatus });
  } catch(err) { next(err); }
};

/* PATCH /api/driver/location */
exports.updateLocation = async (req, res, next) => {
  try {
    const { lat, lng, speed, heading, address } = req.body;
    const driver = await User.findById(req.user._id);
    if (!driver.vehicle)
      return res.status(400).json({ success:false, message:'No vehicle assigned.' });

    const vehicle = await Vehicle.findByIdAndUpdate(driver.vehicle, {
      'liveLocation.coordinates':[+lng,+lat],
      'liveLocation.address'    : address||'',
      'liveLocation.speed'      : speed||0,
      'liveLocation.heading'    : heading||0,
      'liveLocation.lastUpdated': new Date(),
    }, { new:true });

    emitToAll('vehicle_location', {
      vehicleId: vehicle._id, vehicleNo: vehicle.vehicleId,
      driverName: driver.name,
      lat:+lat, lng:+lng, address, speed:speed||0, status: vehicle.status,
      timestamp: new Date(),
    });

    res.json({ success:true, message:'Location updated.' });
  } catch(err) { next(err); }
};

/* GET /api/driver/tasks */
exports.getTasks = async (req, res, next) => {
  try {
    const driver = await User.findById(req.user._id);
    if (!driver.vehicle)
      return res.json({ success:true, tasks:[] });

    const tasks = await Report.find({
      assignedVehicle : driver.vehicle,
      status          : { $nin:['closed','rejected'] },
    })
    .sort({ priority:-1, createdAt:1 })
    .select('reportId status priority wasteType description location images collectionProof createdAt');

    res.json({ success:true, tasks });
  } catch(err) { next(err); }
};

/* POST /api/driver/tasks/:reportId/start */
exports.startTask = async (req, res, next) => {
  try {
    const report = await Report.findOne({ _id:req.params.reportId });
    if (!report) return res.status(404).json({ success:false, message:'Task not found.' });
    report.status = 'in_progress';
    report.timeline.push({ status:'in_progress', changedBy:req.user._id, note:'Driver started collection' });
    await report.save();
    emitToAdmins('report_status_changed', { reportId:report.reportId, status:'in_progress', id:report._id });
    res.json({ success:true, report });
  } catch(err) { next(err); }
};

/* POST /api/driver/tasks/:reportId/complete */
exports.completeTask = async (req, res, next) => {
  try {
    const { wasteKg, driverNote } = req.body;
    const report = await Report.findById(req.params.reportId);
    if (!report) return res.status(404).json({ success:false, message:'Task not found.' });

    const afterPhoto = req.file ? `/uploads/${req.file.filename}` : '';
    if (afterPhoto) report.images.push({ url:afterPhoto, filename:req.file.filename, type:'after' });

    report.collectionProof = {
      ...report.collectionProof,
      afterPhoto, wasteKg:parseFloat(wasteKg)||0, driverNote:driverNote||'',
      collectedAt: new Date(),
    };
    report.status = 'collected';
    report.resolvedAt = new Date();
    report.resolvedBy = req.user._id;
    report.timeline.push({ status:'collected', changedBy:req.user._id, note:`Collected ${wasteKg||0} kg. ${driverNote||''}` });
    await report.save();

    // +20 civic points to citizen
    await User.findByIdAndUpdate(report.reportedBy, { $inc:{ civicPoints:20, resolvedReports:1 } });

    // Notify citizen
    const n = await Notification.create({
      recipient: report.reportedBy, type:'waste_collected',
      title: '🎉 Waste Collected!',
      message: `Waste has been collected from ${report.location.address||'your location'}. Thank you for your report!`,
      data: { reportId:report.reportId, id:report._id }
    });
    emitToUser(String(report.reportedBy), 'notification', n);

    // Update driver vehicle stats
    const driver = await User.findById(req.user._id);
    if (driver.vehicle) {
      await Vehicle.findByIdAndUpdate(driver.vehicle, {
        $inc:{ 'todayStats.wasteKg':parseFloat(wasteKg)||0, 'todayStats.tripsCompleted':1 }
      });
    }

    res.json({ success:true, report });
  } catch(err) { next(err); }
};
