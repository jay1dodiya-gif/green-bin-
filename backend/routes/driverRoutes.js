const r = require('express').Router();
const c = require('../controllers/driverController');
const { protect, allow } = require('../middleware/auth');
const upload = require('../middleware/upload');

r.get ('/dashboard',              protect, allow('driver'), c.getDashboard);
r.patch('/duty',                  protect, allow('driver'), c.toggleDuty);
r.patch('/location',              protect, allow('driver'), c.updateLocation);
r.get ('/tasks',                  protect, allow('driver'), c.getTasks);
r.patch('/tasks/:reportId/start', protect, allow('driver'), c.startTask);
r.post ('/tasks/:reportId/complete', protect, allow('driver'), upload.single('photo'), c.completeTask);
module.exports = r;
