/* ============================================================
   RESET DATABASE SCRIPT
   Clears all collections and reseeds with demo data
   ============================================================ */

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
require('dotenv').config();

const User = require('./models/User');
const Report = require('./models/Report');
const Hotspot = require('./models/Hotspot');
const Vehicle = require('./models/Vehicle');
const CollectionRoute = require('./models/CollectionRoute');

const MONGO = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/swachhcity';

async function resetDatabase() {
  let memoryServer = null;
  try {
    console.log('🔄 Connecting to MongoDB...');
    
    try {
      await mongoose.connect(MONGO);
      console.log('✅ Connected to local MongoDB');
    } catch (err) {
      console.log('⚠️ Local MongoDB not available, using in-memory MongoDB...');
      memoryServer = await MongoMemoryServer.create();
      const memoryUri = memoryServer.getUri();
      await mongoose.connect(memoryUri);
      console.log('✅ Connected to in-memory MongoDB');
    }

    console.log('🗑️ Clearing all collections...');
    
    // Drop all collections
    await User.deleteMany({});
    console.log('  ✓ Cleared Users');
    
    await Report.deleteMany({});
    console.log('  ✓ Cleared Reports');
    
    await Hotspot.deleteMany({});
    console.log('  ✓ Cleared Hotspots');
    
    await Vehicle.deleteMany({});
    console.log('  ✓ Cleared Vehicles');
    
    await CollectionRoute.deleteMany({});
    console.log('  ✓ Cleared Collection Routes');

    console.log('\n🌱 Seeding fresh demo data...');
    
    // Create demo users
    const users = await User.create([
      {
        name: 'Admin User',
        email: 'admin@swachhcity.in',
        password: 'admin123',
        role: 'admin',
        city: 'Gandhinagar',
        state: 'Gujarat',
      },
      {
        name: 'Supervisor Ramesh',
        email: 'supervisor@swachhcity.in',
        password: 'super123',
        role: 'supervisor',
        city: 'Gandhinagar',
        ward: 'Ward 5',
        state: 'Gujarat',
      },
      {
        name: 'Rahul Patel',
        email: 'rahul@example.com',
        password: 'citizen123',
        role: 'citizen',
        city: 'Gandhinagar',
        ward: 'Sector 15',
        state: 'Gujarat',
        civicPoints: 120,
        totalReports: 8,
      },
    ]);

    console.log('✅ Demo users seeded successfully!');
    console.log('\n📋 Demo Credentials:');
    console.log('  👤 Admin     : admin@swachhcity.in / admin123');
    console.log('  👷 Supervisor: supervisor@swachhcity.in / super123');
    console.log('  🙋 Citizen   : rahul@example.com / citizen123');
    console.log('\n✨ Database reset complete! You can now register with new emails.');

    await mongoose.connection.close();
    console.log('\n✅ Connection closed');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error resetting database:', error.message);
    process.exit(1);
  }
}

// Run the reset
resetDatabase();

