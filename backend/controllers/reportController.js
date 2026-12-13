/* ============================================================
   CONTROLLER: reportController.js  v2
   Full lifecycle with timeline, notifications, priority
   ============================================================ */
const Report       = require('../models/Report');
const User         = require('../models/User');
const Notification = require('../models/Notification');
const { emitToUser, emitToAdmins } = require('../utils/socket');

/* helper — add timeline entry + notify citizen */
async function changeStatus(report, status, changedBy, note, extra = {}) {
  report.status = status;
  report.timeline.push({ status, changedBy: changedBy?._id || changedBy, note });
  Object.assign(report, extra);
  await report.save();

  // Notify citizen
  const notifMap = {
    verified         : { type:'report_verified',   title:'Report Verified ✅',         message:`Your report ${report.reportId} has been verified.`,                icon:'check-circle' },
    assigned         : { type:'vehicle_assigned',  title:'Vehicle Assigned 🚛',         message:`A collection vehicle is assigned to your report ${report.reportId}.`, icon:'truck' },
    vehicle_dispatched:{ type:'vehicle_dispatched',title:'Vehicle On the Way 🚛',       message:`Vehicle is on the way to collect waste from ${report.location.address||'your location'}.`, icon:'truck' },
    collected        : { type:'waste_collected',   title:'Waste Collected ✅',          message:`Waste near ${report.location.address||'your location'} has been collected!`, icon:'check' },
    closed           : { type:'report_closed',     title:'Complaint Closed 🎉',         message:`Your complaint ${report.reportId} is closed. Thank you for helping keep the city clean!`, icon:'star' },
    rejected         : { type:'report_rejected',   title:'Report Rejected ❌',          message:`Your report ${report.reportId} has been rejected. Reason: ${note||'Not specified'}`, icon:'x-circle' },
    in_progress      : { type:'report_inprogress', title:'Collection In Progress 🔧',   message:`Waste collection is in progress for your report ${report.reportId}.`, icon:'settings' },
  };
  const notif = notifMap[status];
  if (notif) {
    const n = await Notification.create({ recipient: report.reportedBy, ...notif, data: { reportId: report.reportId, id: report._id } });
    emitToUser(String(report.reportedBy), 'notification', n);
  }
  // Emit to admins/supervisors
  emitToAdmins('report_status_changed', { reportId: report.reportId, status, id: report._id });
  return report;
}

/* POST /api/reports */
exports.createReport = async (req, res, next) => {
  try {
    const { wasteType, description, lat, lng, address, city, state, ward, landmark, priority, isEmergency } = req.body;
    if (!wasteType || !description || lat == null || lng == null)
      return res.status(400).json({ success:false, message:'wasteType, description, lat, lng required.' });

    const images = [];
    if (req.file) images.push({ url:`/uploads/${req.file.filename}`, filename:req.file.filename, type:'before' });

    // Auto-priority based on location type
    const emergencyFlag = isEmergency === true || isEmergency === 'true';
    let autoPriority = priority || 'medium';
    if (emergencyFlag) autoPriority = 'critical';

    const report = await new Report({
      reportedBy : req.user._id,
      wasteType, description,
      priority   : autoPriority,
      isEmergency: emergencyFlag,
      images,
      location   : { type:'Point', coordinates:[parseFloat(lng), parseFloat(lat)], address:address||'', city:city||'', state:state||'', ward:ward||'', landmark:landmark||'' },
      timeline   : [{ status:'pending', changedBy: req.user._id, note:'Complaint submitted by citizen' }],
    }).save();

    await User.findByIdAndUpdate(req.user._id, { $inc:{ totalReports:1, civicPoints:10 } });

    // Notify citizen
    await Notification.create({
      recipient: req.user._id, type:'report_received',
      title:'Complaint Received 📋',
      message:`Your complaint ${report.reportId} has been received. We will verify and take action shortly.`,
      icon:'clipboard', data:{ reportId:report.reportId, id:report._id },
    });

    emitToAdmins('new_report', { reportId:report.reportId, priority:autoPriority, area:address });

    const populated = await Report.findById(report._id).populate('reportedBy','name city');
    res.status(201).json({ success:true, report: populated });
  } catch(err) { next(err); }
};

/* GET /api/reports */
exports.getReports = async (req, res, next) => {
  try {
    const { status, wasteType, city, ward, priority, lat, lng, radius, page=1, limit=20 } = req.query;
    const filter = {};
    if (status)    filter.status = status;
    if (wasteType) filter.wasteType = wasteType;
    if (city)      filter['location.city'] = new RegExp(city,'i');
    if (ward)      filter['location.ward'] = new RegExp(ward,'i');
    if (priority)  filter.priority = priority;
    if (lat && lng && radius) {
      filter.location = { $near:{ $geometry:{ type:'Point', coordinates:[parseFloat(lng),parseFloat(lat)] }, $maxDistance: parseFloat(radius)*1000 } };
    }
    const skip = (parseInt(page)-1)*parseInt(limit);
    const [total, reports] = await Promise.all([
      Report.countDocuments(filter),
      Report.find(filter).populate('reportedBy','name city').populate('assignedVehicle','vehicleId').sort({ createdAt:-1 }).skip(skip).limit(parseInt(limit)),
    ]);
    res.json({ success:true, total, page:parseInt(page), pages:Math.ceil(total/limit), reports });
  } catch(err) { next(err); }
};

/* GET /api/reports/my */
exports.getMyReports = async (req, res, next) => {
  try {
    const reports = await Report.find({ reportedBy:req.user._id })
      .populate('assignedVehicle','vehicleId status liveLocation')
      .sort({ createdAt:-1 });
    res.json({ success:true, reports });
  } catch(err) { next(err); }
};

/* GET /api/reports/stats */
exports.getStats = async (req, res, next) => {
  try {
    const { city } = req.query;
    const match = city ? { 'location.city': new RegExp(city,'i') } : {};
    const [total, resolved, pending, inProgress, critical] = await Promise.all([
      Report.countDocuments(match),
      Report.countDocuments({ ...match, status:{ $in:['collected','closed'] } }),
      Report.countDocuments({ ...match, status:'pending' }),
      Report.countDocuments({ ...match, status:{ $in:['assigned','in_progress','vehicle_dispatched'] } }),
      Report.countDocuments({ ...match, priority:'critical' }),
    ]);
    const weekly = await Promise.all(Array.from({length:7},(_,i)=>{
      const d = new Date(); d.setDate(d.getDate()-i);
      const start = new Date(d); start.setHours(0,0,0,0);
      const end   = new Date(d); end.setHours(23,59,59,999);
      return Report.countDocuments({ ...match, createdAt:{ $gte:start, $lte:end }});
    }));
    res.json({ success:true, stats:{ total, resolved, pending, inProgress, critical, weekly: weekly.reverse() } });
  } catch(err) { next(err); }
};

/* GET /api/reports/:id */
exports.getReport = async (req, res, next) => {
  try {
    const r = await Report.findById(req.params.id)
      .populate('reportedBy','name email city phone')
      .populate('assignedVehicle','vehicleId status liveLocation driverName driverPhone')
      .populate('assignedDriver','name phone')
      .populate('timeline.changedBy','name role');
    if (!r) return res.status(404).json({ success:false, message:'Report not found.' });
    res.json({ success:true, report:r });
  } catch(err) { next(err); }
};

/* PATCH /api/reports/:id/status */
exports.updateStatus = async (req, res, next) => {
  try {
    let { status, note, remarks, assignedVehicle, assignedDriver } = req.body;
    if (status === 'resolved') status = 'closed';
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ success:false, message:'Report not found.' });

    const extra = {};
    if (remarks !== undefined) extra.remarks = remarks;
    if (assignedVehicle) {
      extra.assignedVehicle = assignedVehicle;
      extra.assignedAt = new Date();
      if (!assignedDriver) {
        const Vehicle = require('../models/Vehicle');
        const v = await Vehicle.findById(assignedVehicle).select('assignedDriver');
        if (v?.assignedDriver) extra.assignedDriver = v.assignedDriver;
      }
    }
    if (assignedDriver)  { extra.assignedDriver  = assignedDriver; }
    if (status === 'closed' || status === 'collected') {
      if (!report.resolvedAt) {
        extra.resolvedAt = new Date();
        extra.resolvedBy = req.user._id;
        await User.findByIdAndUpdate(report.reportedBy, { $inc:{ resolvedReports:1, civicPoints:20 } });
      }
    }
    await changeStatus(report, status, req.user._id, note || remarks, extra);
    res.json({ success:true, report });
  } catch(err) { next(err); }
};

/* POST /api/reports/:id/collection-proof */
exports.uploadProof = async (req, res, next) => {
  try {
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ success:false, message:'Report not found.' });

    const { photoType, wasteKg, driverNote } = req.body;
    if (req.file) {
      const imgEntry = { url:`/uploads/${req.file.filename}`, filename:req.file.filename, type: photoType === 'after' ? 'after' : 'before' };
      report.images.push(imgEntry);

      if (photoType === 'before') {
        report.collectionProof = { ...report.collectionProof, beforePhoto:`/uploads/${req.file.filename}` };
      } else if (photoType === 'after') {
        report.collectionProof = {
          ...report.collectionProof,
          afterPhoto  : `/uploads/${req.file.filename}`,
          wasteKg     : parseFloat(wasteKg) || 0,
          driverNote  : driverNote || '',
          collectedAt : new Date(),
        };
        await changeStatus(report, 'collected', req.user._id, `${wasteKg||0} kg collected`);
        // +20 civic points to citizen
        await User.findByIdAndUpdate(report.reportedBy, { $inc:{ civicPoints:20 } });
      }
    }
    await report.save();
    res.json({ success:true, report });
  } catch(err) { next(err); }
};

/* POST /api/reports/:id/feedback */
exports.submitFeedback = async (req, res, next) => {
  try {
    const Feedback = require('../models/Feedback');
    const report = await Report.findById(req.params.id);
    if (!report) return res.status(404).json({ success:false, message:'Report not found.' });
    if (String(report.reportedBy) !== String(req.user._id))
      return res.status(403).json({ success:false, message:'Can only give feedback on your own reports.' });

    const { rating, comment, speedRating, cleanlinessRating, staffBehavior, wouldRecommend } = req.body;
    const fb = await Feedback.findOneAndUpdate(
      { report: report._id },
      { citizen: req.user._id, driver: report.assignedDriver, vehicle: report.assignedVehicle, rating, comment, speedRating, cleanlinessRating, staffBehavior, wouldRecommend },
      { upsert:true, new:true }
    );

    report.feedback = { rating, comment, givenAt: new Date() };
    if (report.status === 'collected') await changeStatus(report, 'closed', req.user._id, 'Citizen provided feedback');
    else await report.save();

    // +5 points for feedback
    await User.findByIdAndUpdate(req.user._id, { $inc:{ civicPoints:5 } });
    res.json({ success:true, feedback:fb });
  } catch(err) { next(err); }
};
