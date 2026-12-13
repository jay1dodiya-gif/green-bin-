const r = require('express').Router();
const c = require('../controllers/hotspotController');
const { protect, allow } = require('../middleware/auth');

r.get ('/auto-detect',   protect, allow('admin','supervisor'), c.autoDetect);
r.get ('/predict',       c.predict);
r.get ('/',              c.getHotspots);
r.post('/',              protect, allow('admin','supervisor'), c.createHotspot);
r.patch('/:id/resolve',  protect, allow('admin','supervisor'), c.resolveHotspot);
module.exports = r;
