const r = require('express').Router();
const c = require('../controllers/routeController');
const { protect, allow } = require('../middleware/auth');

r.get ('/',                    c.getRoutes);
r.post('/',                    protect, allow('admin','supervisor'), c.createRoute);
r.post('/build-from-reports',  protect, allow('admin','supervisor'), c.buildFromReports);
r.get ('/:id',                 c.getRoute);
r.patch('/:id/status',         protect, allow('admin','supervisor'), c.updateStatus);
r.patch('/:id/optimize',       protect, allow('admin','supervisor'), c.optimizeRoute);
module.exports = r;
