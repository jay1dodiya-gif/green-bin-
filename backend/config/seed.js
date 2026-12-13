/* ============================================================
   SEED — config/seed.js
   Populates MongoDB with demo data for testing
   Run: npm run seed
   ============================================================ */

const mongoose        = require('mongoose');
const bcrypt          = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const User            = require('../models/User');
const Vehicle         = require('../models/Vehicle');
const Hotspot         = require('../models/Hotspot');
const CollectionRoute = require('../models/CollectionRoute');
const Report          = require('../models/Report');

const MONGO = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/swachhcity';

async function connectDatabase() {
  try {
    await mongoose.connect(MONGO);
    console.log('✅ Connected to MongoDB');
  } catch (err) {
    console.warn('⚠️ MongoDB not available at', MONGO, '. Using in-memory MongoDB for testing.');
    const memoryServer = await MongoMemoryServer.create();
    await mongoose.connect(memoryServer.getUri());
    console.log('✅ Connected to in-memory MongoDB');
  }
}

async function seed() {
  try {
    await connectDatabase();

    // Clear existing data
    await Promise.all([
      User.deleteMany({}),
      Vehicle.deleteMany({}),
      Hotspot.deleteMany({}),
      CollectionRoute.deleteMany({}),
      Report.deleteMany({}),
    ]);
    console.log('🗑️  Old data cleared');

    /* ---- USERS ---- */
    const adminUser = await User.create({
      name    : 'Admin User',
      email   : 'admin@swachhcity.in',
      password: 'admin123',
      role    : 'admin',
      city    : 'Gandhinagar',
      state   : 'Gujarat',
    });
    const supervisor = await User.create({
      name    : 'Supervisor Ramesh',
      email   : 'supervisor@swachhcity.in',
      password: 'super123',
      role    : 'supervisor',
      city    : 'Gandhinagar',
      ward    : 'Ward 5',
      state   : 'Gujarat',
    });
    const citizen = await User.create({
      name        : 'Rahul Patel',
      email       : 'rahul@example.com',
      password    : 'citizen123',
      role        : 'citizen',
      city        : 'Gandhinagar',
      ward        : 'Sector 15',
      state       : 'Gujarat',
      civicPoints : 120,
      totalReports: 8,
    });
    console.log('👤 Users seeded');

    /* ---- VEHICLES ---- */
    const vehicles = await Vehicle.insertMany([
      { vehicleId:'GJ-01-WC-1021', status:'active',  city:'Gandhinagar', state:'Gujarat', stateCode:'GJ',
        driverName:'Kishan Solanki', routeName:'Route A',
        liveLocation:{ type:'Point', coordinates:[72.636, 23.216], address:'Sector 15, Gandhinagar' }},
      { vehicleId:'GJ-01-WC-1045', status:'active',  city:'Gandhinagar', state:'Gujarat', stateCode:'GJ',
        driverName:'Mukesh Rao',    routeName:'Route B',
        liveLocation:{ type:'Point', coordinates:[72.648, 23.221], address:'Sector 21, Gandhinagar' }},
      { vehicleId:'GJ-01-WC-1033', status:'delayed', city:'Gandhinagar', state:'Gujarat', stateCode:'GJ',
        driverName:'Suresh Kumar',  routeName:'Route C',
        liveLocation:{ type:'Point', coordinates:[72.628, 23.230], address:'Sector 7, Gandhinagar' }},
      { vehicleId:'GJ-01-WC-1058', status:'active',  city:'Gandhinagar', state:'Gujarat', stateCode:'GJ',
        driverName:'Dinesh Patel',  routeName:'Route D',
        liveLocation:{ type:'Point', coordinates:[72.655, 23.210], address:'Kudasan, Gandhinagar' }},
      { vehicleId:'GJ-01-WC-1062', status:'offline', city:'Gandhinagar', state:'Gujarat', stateCode:'GJ',
        driverName:'Amitbhai Shah', routeName:'—',
        liveLocation:{ type:'Point', coordinates:[72.640, 23.200], address:'Infocity, Gandhinagar' }},
    ]);
    console.log('🚛 Vehicles seeded');

    /* ---- COLLECTION ROUTES ---- */
    const routes = await CollectionRoute.insertMany([
      { name:'Route A', routeLabel:'Route A — North Corridor',
        city:'Gandhinagar', state:'Gujarat', status:'active', vehiclesAssigned:2, isActive:true,
        totalDistance:'18.4 km', estimatedTime:'2h 10m',
        vehicles:[vehicles[0]._id],
        collectionPoints:[
          { area:'Sector 15', order:1, coordinates:[72.636,23.216] },
          { area:'Sector 16', order:2, coordinates:[72.640,23.218] },
          { area:'Sector 17', order:3, coordinates:[72.645,23.220] },
          { area:'Kudasan',   order:4, coordinates:[72.655,23.210] },
        ]},
      { name:'Route B', routeLabel:'Route B — Central Loop',
        city:'Gandhinagar', state:'Gujarat', status:'active', vehiclesAssigned:1, isActive:true,
        totalDistance:'14.2 km', estimatedTime:'1h 45m',
        vehicles:[vehicles[1]._id],
        collectionPoints:[
          { area:'Sector 21', order:1, coordinates:[72.648,23.221] },
          { area:'Sector 22', order:2, coordinates:[72.650,23.224] },
          { area:'Sector 11', order:3, coordinates:[72.635,23.228] },
          { area:'Sector 5',  order:4, coordinates:[72.630,23.235] },
        ]},
      { name:'Route C', routeLabel:'Route C — West Track',
        city:'Gandhinagar', state:'Gujarat', status:'delayed', vehiclesAssigned:1, isActive:true,
        totalDistance:'22.1 km', estimatedTime:'2h 40m',
        vehicles:[vehicles[2]._id],
        collectionPoints:[
          { area:'Sector 7',  order:1, coordinates:[72.628,23.230] },
          { area:'Sector 8',  order:2, coordinates:[72.625,23.234] },
          { area:'Sector 9',  order:3, coordinates:[72.622,23.238] },
          { area:'Sargasan',  order:4, coordinates:[72.618,23.242] },
        ]},
    ]);
    console.log('🗺️  Routes seeded');

    /* ---- HOTSPOTS ---- */
    await Hotspot.insertMany([
      { area:'Sector 15 Market', zone:'North Zone', city:'Gandhinagar', state:'Gujarat',
        riskLevel:'high', estimatedWaste:'2.4 tons', weeklyIncrease:'+34%', reportCount:8,
        suggestedAction:'Deploy 2 extra vehicles immediately',
        location:{ type:'Point', coordinates:[72.636,23.216] }},
      { area:'Kudasan Chowk', zone:'East Zone', city:'Gandhinagar', state:'Gujarat',
        riskLevel:'high', estimatedWaste:'1.9 tons', weeklyIncrease:'+28%', reportCount:6,
        suggestedAction:'Alert supervisor, increase collection frequency',
        location:{ type:'Point', coordinates:[72.655,23.210] }},
      { area:'Sector 7 Junction', zone:'West Zone', city:'Gandhinagar', state:'Gujarat',
        riskLevel:'medium', estimatedWaste:'1.1 tons', weeklyIncrease:'+15%', reportCount:4,
        suggestedAction:'Schedule extra pickup on Mon, Wed, Fri',
        location:{ type:'Point', coordinates:[72.628,23.230] }},
      { area:'Infocity Bus Stand', zone:'South Zone', city:'Gandhinagar', state:'Gujarat',
        riskLevel:'low', estimatedWaste:'0.5 tons', weeklyIncrease:'+6%', reportCount:2,
        suggestedAction:'Continue current schedule, monitor daily',
        location:{ type:'Point', coordinates:[72.640,23.200] }},
    ]);
    console.log('🔥 Hotspots seeded');

    /* ---- REPORTS ---- */
    await Report.insertMany([
      { reportedBy:citizen._id, wasteType:'plastic', description:'Large pile of plastic waste near bus stop',
        location:{ type:'Point', coordinates:[72.636,23.216], address:'Sector 15, Gandhinagar', city:'Gandhinagar', state:'Gujarat' },
        status:'pending', priority:'high' },
      { reportedBy:citizen._id, wasteType:'organic', description:'Garbage bin overflowing near park',
        location:{ type:'Point', coordinates:[72.648,23.221], address:'Sector 21, Gandhinagar', city:'Gandhinagar', state:'Gujarat' },
        status:'resolved', priority:'medium', resolvedAt:new Date(), resolvedBy:supervisor._id },
      { reportedBy:citizen._id, wasteType:'hazardous', description:'Chemical waste dumped on roadside',
        location:{ type:'Point', coordinates:[72.628,23.230], address:'Sector 7, Gandhinagar', city:'Gandhinagar', state:'Gujarat' },
        status:'in_progress', priority:'high' },
    ]);
    console.log('📋 Reports seeded');

    console.log('\n✅ SEED COMPLETE');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('👤 Admin     : admin@swachhcity.in     / admin123');
    console.log('👷 Supervisor: supervisor@swachhcity.in / super123');
    console.log('🙋 Citizen   : rahul@example.com       / citizen123');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  }
}

seed();
