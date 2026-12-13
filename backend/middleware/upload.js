/* ============================================================
   MIDDLEWARE: upload.js
   Multer file upload config for waste report images
   ============================================================ */

const multer = require('multer');
const path   = require('path');
const fs     = require('fs');

/* ---- Ensure uploads folder exists ---- */
const uploadDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

/* ---- Storage config ---- */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // unique filename: timestamp-randomnum.ext
    const ext      = path.extname(file.originalname).toLowerCase();
    const filename = `waste-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
    cb(null, filename);
  },
});

/* ---- File type filter: images only ---- */
const fileFilter = (req, file, cb) => {
  const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.heic'];
  const ext     = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Only image files are allowed (jpg, jpeg, png, webp, heic)'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 },  // 10MB
});

module.exports = upload;
