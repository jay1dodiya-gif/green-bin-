const r = require('express').Router();
const c = require('../controllers/vehicleController');
const { protect, allow } = require('../middleware/auth');

r.get ('/stats',              c.getStats);
r.get ('/',                   c.getVehicles);
r.post('/',                   protect, allow('admin','supervisor'), c.createVehicle);
r.get ('/:id',                c.getVehicle);
r.patch('/:id/location',      protect, c.updateLocation);
r.patch('/:id/status',        protect, allow('admin','supervisor'), c.updateStatus);
r.post('/:id/assign-driver',  protect, allow('admin','supervisor'), c.assignDriver);
r.delete('/:id',              protect, allow('admin'), c.deleteVehicle);
module.exports = r;
