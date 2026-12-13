/* ============================================================
   SWACHHCITY — server.js  v3 FINAL
   Express + Socket.io + MongoDB
   No hardcoded user data shown to frontend
   Seeds only system accounts (hidden from citizen portal)
   ============================================================ */
'use strict';
const express = require('express');
const http    = require('http');
const { Server: SocketIO } = require('socket.io');
const mongoose = require('mongoose');
const cors     = require('cors');
const morgan   = require('morgan');
const path     = require('path');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app    = express();
const server = http.createServer(app);
const io     = new SocketIO(server, {
  cors: { origin: '*', methods: ['GET','POST','PATCH'] },
  transports: ['websocket','polling'],
});

/* Share io with controllers */
const socketUtil = require('./utils/socket');
socketUtil.setIO(io);

/* ============================================================
   MIDDLEWARE
   ============================================================ */
app.use(cors({ origin:'*', methods:['GET','POST','PUT','PATCH','DELETE'], allowedHeaders:['Content-Type','Authorization'] }));
app.use(express.json({ limit:'20mb' }));
app.use(express.urlencoded({ extended:true }));
app.use(morgan('dev'));

/* Rate limiting */
const limiter = rateLimit({ windowMs:15*60*1000, max:300, standardHeaders:true, legacyHeaders:false });
app.use('/api/', limiter);

/* Static files */
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use(express.static(path.join(__dirname, '..')));  // serves all frontend portals

/* ============================================================
   API ROUTES
   ============================================================ */
app.use('/api/auth',          require('./routes/authRoutes'));
app.use('/api/reports',       require('./routes/reportRoutes'));
app.use('/api/vehicles',      require('./routes/vehicleRoutes'));
app.use('/api/hotspots',      require('./routes/hotspotRoutes'));
app.use('/api/routes',        require('./routes/collectionRoutes'));
app.use('/api/users',         require('./routes/userRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/dustbins',      require('./routes/dustbinRoutes'));
app.use('/api/driver',        require('./routes/driverRoutes'));
app.use('/api/analytics',     require('./routes/analyticsRoutes'));

/* Health check */
app.get('/api/health', (req, res) => {
  const s = mongoose.connection.readyState;
  res.json({ status:s===1?'ok':'degraded', db:['disconnected','connected','connecting','disconnecting'][s]||'unknown', time:new Date().toISOString(), uptime:Math.floor(process.uptime()) });
});

/* 404 */
app.use((req, res) => res.status(404).json({ success:false, message:`Route ${req.originalUrl} not found` }));

/* Error handler */
app.use((err, req, res, next) => {
  console.error('❌', err.message);
  res.status(err.status||500).json({ success:false, message: err.message||'Internal Server Error' });
});

/* ============================================================
   SOCKET.IO — Real-time vehicle tracking + notifications
   ============================================================ */
io.on('connection', socket => {
  console.log(`🔌 Socket connected: ${socket.id}`);

  /* Client tells us who they are */
  socket.on('join', ({ userId, role }) => {
    if (userId) socket.join(`user_${userId}`);
    if (role === 'admin' || role === 'supervisor') socket.join('admins');
    if (role === 'driver') socket.join('drivers');
    console.log(`👤 Socket ${socket.id} joined as ${role || 'unknown'} (user: ${userId || 'anon'})`);
  });

  /* Driver sends GPS update */
  socket.on('driver_location', ({ vehicleId, vehicleDbId, lat, lng, speed, address, driverName }) => {
    // Broadcast to admin room and specific vehicle watchers
    io.to('admins').emit('vehicle_location', { vehicleId, vehicleDbId, lat, lng, speed, address, driverName, timestamp: new Date() });
    io.emit('vehicle_location_' + vehicleDbId, { lat, lng, speed, address, timestamp: new Date() });
  });

  /* Citizen joins specific vehicle tracking room */
  socket.on('track_vehicle', ({ vehicleDbId }) => {
    if (vehicleDbId) socket.join('track_' + vehicleDbId);
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Socket disconnected: ${socket.id}`);
  });
});

/* ============================================================
   DATABASE  (auto-reconnect + in-memory fallback)
   ============================================================ */
const PORT  = process.env.PORT      || 5000;
const MONGO = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/swachhcity';

mongoose.connection.on('disconnected', () => {
  // Only retry if we were using a real MongoDB (not in-memory)
  if (mongoose._usingRealMongo && mongoose.connection.readyState === 0) {
    console.warn('⚠️  MongoDB disconnected — retry in 5s...');
    setTimeout(() => mongoose.connect(MONGO).catch(()=>{}), 5000);
  }
});
mongoose.connection.on('reconnected', () => console.log('✅ MongoDB reconnected'));
mongoose.connection.on('error', err  => console.error('❌ Mongoose:', err.message));

async function connectDB() {
  const opts = { serverSelectionTimeoutMS:1500, socketTimeoutMS:45000, maxPoolSize:10 };
  for (let i=1;i<=2;i++) {
    try { await mongoose.connect(MONGO, opts); mongoose._usingRealMongo = true; console.log('✅ MongoDB:', MONGO); return; }
    catch(e) {
      console.warn(`⚠️  Attempt ${i}/2: ${e.message}`);
      if (i<2) await new Promise(r=>setTimeout(r,1000));
    }
  }
  console.warn('⚠️  Using in-memory MongoDB (data resets on restart — install MongoDB for persistence)');
  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mms = await MongoMemoryServer.create();
  await mongoose.disconnect().catch(()=>{});
  await mongoose.connect(mms.getUri(), opts);
  console.log('✅ In-memory MongoDB ready');
}

/* ============================================================
   SEED — System accounts + demo data
   No hardcoded data visible in citizen portal
   ============================================================ */
async function seedAll() {
  const User            = require('./models/User');
  const Vehicle         = require('./models/Vehicle');
  const Hotspot         = require('./models/Hotspot');
  const CollectionRoute = require('./models/CollectionRoute');
  const Report          = require('./models/Report');
  const Dustbin         = require('./models/Dustbin');
  const Ward            = require('./models/Ward');

  /* ---- System accounts (admin + demo driver) ---- */
  let admin, supervisor, driver1;
  if ((await User.countDocuments()) === 0) {
    admin      = await new User({ name:'System Admin',      email:'admin@swachhcity.in',        password:'Admin@123',  role:'admin',      city:'',            state:'', isVerified:true }).save();
    supervisor = await new User({ name:'City Supervisor',   email:'supervisor@swachhcity.in',   password:'Super@123',  role:'supervisor', city:'',            state:'', isVerified:true }).save();
    driver1    = await new User({ name:'Driver Account 1',  email:'driver1@swachhcity.in',      password:'Driver@123', role:'driver',     city:'',            state:'', isVerified:true }).save();
    console.log('✅ System accounts created');
    console.log('   admin@swachhcity.in       / Admin@123');
    console.log('   supervisor@swachhcity.in  / Super@123');
    console.log('   driver1@swachhcity.in     / Driver@123');
  } else {
    admin      = await User.findOne({ role:'admin' });
    supervisor = await User.findOne({ role:'supervisor' });
    driver1    = await User.findOne({ role:'driver' });
  }

  /* ---- Demo vehicles (only seeded for demo; no personal data) ---- */
  if ((await Vehicle.countDocuments()) === 0) {
    const v1 = await Vehicle.create({ vehicleId:'SWC-WC-001', type:'compactor', capacityKg:5000, status:'active',  routeName:'Route A', city:'Demo City', state:'Demo State', stateCode:'XX', liveLocation:{ type:'Point', coordinates:[0,0] }, assignedDriver: driver1?._id, driverName: driver1?.name || 'Driver Account 1' });
    const v2 = await Vehicle.create({ vehicleId:'SWC-WC-002', type:'tipper',    capacityKg:4000, status:'active',  routeName:'Route B', city:'Demo City', state:'Demo State', stateCode:'XX', liveLocation:{ type:'Point', coordinates:[0,0] } });
    const v3 = await Vehicle.create({ vehicleId:'SWC-WC-003', type:'compactor', capacityKg:5000, status:'offline', routeName:'—',       city:'Demo City', state:'Demo State', stateCode:'XX', liveLocation:{ type:'Point', coordinates:[0,0] } });

    if (driver1) await User.findByIdAndUpdate(driver1._id, { vehicle: v1._id });

    /* ---- Demo routes ---- */
    if ((await CollectionRoute.countDocuments()) === 0) {
      const seededRoutes = await CollectionRoute.insertMany([
        { name:'Route A', routeLabel:'Route A — North Sector', status:'active', vehiclesAssigned:1, totalDistance:'~15 km', estimatedTime:'~2h', vehicles:[v1._id], city:'Demo City', collectionPoints:[] },
        { name:'Route B', routeLabel:'Route B — South Sector', status:'active', vehiclesAssigned:1, totalDistance:'~12 km', estimatedTime:'~1h 45m', vehicles:[v2._id], city:'Demo City', collectionPoints:[] },
        { name:'Route C', routeLabel:'Route C — East Sector',  status:'inactive',vehiclesAssigned:0, totalDistance:'—',     estimatedTime:'—',      vehicles:[],        city:'Demo City', collectionPoints:[] },
      ]);
      await Vehicle.findByIdAndUpdate(v1._id, { assignedRoute: seededRoutes[0]._id });
      await Vehicle.findByIdAndUpdate(v2._id, { assignedRoute: seededRoutes[1]._id });
      console.log('✅ Demo routes seeded (3)');
    }
    console.log('✅ Demo vehicles seeded (3)');
  }

  /* ---- Demo dustbins ---- */
  if ((await Dustbin.countDocuments()) === 0) {
    await Dustbin.insertMany(
      Array.from({length:5},(_,i)=>({
        dustbinId  : `BIN-00${i+1}`,
        ward       : `Ward ${i+1}`,
        city       : 'Demo City',
        address    : `Near landmark ${i+1}`,
        fillLevel  : Math.floor(Math.random()*90),
        status     : 'normal',
        location   : { type:'Point', coordinates:[0,0] },
      }))
    );
    console.log('✅ Demo dustbins seeded (5)');
  }

  /* ---- Demo hotspots (system-generated, not tied to user) ---- */
  if ((await Hotspot.countDocuments()) === 0) {
    await Hotspot.insertMany([
      { area:'Demo Zone A', riskLevel:'high',   city:'Demo City', estimatedWaste:'2 tons', weeklyIncrease:'+30%', reportCount:0, suggestedAction:'Deploy extra vehicles', autoGenerated:true, location:{type:'Point',coordinates:[0,0]} },
      { area:'Demo Zone B', riskLevel:'medium', city:'Demo City', estimatedWaste:'1 ton',  weeklyIncrease:'+15%', reportCount:0, suggestedAction:'Increase collection frequency', autoGenerated:true, location:{type:'Point',coordinates:[0,0]} },
      { area:'Demo Zone C', riskLevel:'low',    city:'Demo City', estimatedWaste:'0.5 tons',weeklyIncrease:'+5%', reportCount:0, suggestedAction:'Monitor daily', autoGenerated:true, location:{type:'Point',coordinates:[0,0]} },
    ]);
    console.log('✅ Demo hotspots seeded (3) — areas update based on real citizen reports');
  }

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🚀 SwachhCity backend ready!');
  console.log('📌 NOTE: No citizen personal data is hardcoded.');
  console.log('   Citizens register at /auth/register.html');
  console.log('   Real locations + areas come from GPS after registration.');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
}

/* ============================================================
   START SERVER
   ============================================================ */
connectDB()
  .then(async () => {
    await seedAll();
    server.listen(PORT, () => {
      console.log(`🚀 Server    : http://localhost:${PORT}`);
      console.log(`🌐 Citizen   : http://localhost:${PORT}/index.html`);
      console.log(`🔧 Admin     : http://localhost:${PORT}/admin/index.html`);
      console.log(`🚛 Driver    : http://localhost:${PORT}/driver/index.html`);
      console.log(`🔑 Auth      : http://localhost:${PORT}/auth/login.html`);
    });
  })
  .catch(err => { console.error('❌ Startup failed:', err.message); process.exit(1); });

module.exports = { app, server, io };
