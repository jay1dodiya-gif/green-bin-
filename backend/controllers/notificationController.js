/* ============================================================
   CONTROLLER: notificationController.js
   ============================================================ */
const Notification = require('../models/Notification');

exports.getMyNotifications = async (req, res, next) => {
  try {
    const { page=1, limit=20, unreadOnly } = req.query;
    const filter = { recipient: req.user._id };
    if (unreadOnly === 'true') filter.isRead = false;
    const skip  = (parseInt(page)-1)*parseInt(limit);
    const total = await Notification.countDocuments(filter);
    const notifs= await Notification.find(filter).sort({ createdAt:-1 }).skip(skip).limit(parseInt(limit));
    const unreadCount = await Notification.countDocuments({ recipient:req.user._id, isRead:false });
    res.json({ success:true, total, unreadCount, page:parseInt(page), pages:Math.ceil(total/limit), notifications:notifs });
  } catch(err) { next(err); }
};

exports.markRead = async (req, res, next) => {
  try {
    await Notification.findOneAndUpdate(
      { _id:req.params.id, recipient:req.user._id },
      { isRead:true, readAt:new Date() }
    );
    res.json({ success:true });
  } catch(err) { next(err); }
};

exports.markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ recipient:req.user._id, isRead:false }, { isRead:true, readAt:new Date() });
    res.json({ success:true, message:'All notifications marked as read.' });
  } catch(err) { next(err); }
};

exports.deleteNotification = async (req, res, next) => {
  try {
    await Notification.findOneAndDelete({ _id:req.params.id, recipient:req.user._id });
    res.json({ success:true });
  } catch(err) { next(err); }
};
