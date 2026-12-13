const r = require('express').Router();
const c = require('../controllers/analyticsController');
const { protect, allow } = require('../middleware/auth');

r.get('/overview',           c.getOverview);
r.get('/daily',              c.getDaily);
r.get('/waste-types',        c.getWasteTypes);
r.get('/area-wise',          c.getAreaWise);
r.get('/vehicle-performance',protect, allow('admin','supervisor'), c.getVehiclePerformance);
r.get('/leaderboard',        c.getLeaderboard);
module.exports = r;
