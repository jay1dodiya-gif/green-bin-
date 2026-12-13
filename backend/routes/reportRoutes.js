const r = require('express').Router();
const c = require('../controllers/reportController');
const { protect, allow } = require('../middleware/auth');
const upload = require('../middleware/upload');

r.get ('/stats',               c.getStats);
r.get ('/my',                  protect, c.getMyReports);
r.get ('/',                    c.getReports);
r.post('/',                    protect, upload.single('image'), c.createReport);
r.get ('/:id',                 c.getReport);
r.patch('/:id/status',         protect, allow('admin','supervisor'), c.updateStatus);
r.post('/:id/proof',           protect, upload.single('photo'), c.uploadProof);
r.post('/:id/feedback',        protect, c.submitFeedback);
module.exports = r;
