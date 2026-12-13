const r = require('express').Router();
const c = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

r.get ('/',                  protect, c.getMyNotifications);
r.patch('/read-all',         protect, c.markAllRead);
r.patch('/:id/read',         protect, c.markRead);
r.delete('/:id',             protect, c.deleteNotification);
module.exports = r;
