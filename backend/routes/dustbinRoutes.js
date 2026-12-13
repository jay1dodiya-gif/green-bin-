const r = require('express').Router();
const c = require('../controllers/dustbinController');
const { protect, allow } = require('../middleware/auth');

r.get ('/stats',              c.getStats);
r.post('/simulate',           protect, allow('admin','supervisor'), c.simulateSensors);
r.get ('/',                   c.getDustbins);
r.post('/',                   protect, allow('admin','supervisor'), c.createDustbin);
r.patch('/:id/sensor',        c.updateSensor);  // Called by IoT device (no auth for demo)
r.patch('/:id/collected',     protect, c.markCollected);
module.exports = r;
