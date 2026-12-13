/* ============================================================
   SOCKET.IO UTILITY
   Shared io instance + helper emitters
   ============================================================ */
let _io = null;

/* Called once from server.js after io is created */
function setIO(io) { _io = io; }

/* Emit to everyone connected */
function emitToAll(event, data) {
  if (_io) _io.emit(event, data);
}

/* Emit only to admin/supervisor room */
function emitToAdmins(event, data) {
  if (_io) _io.to('admins').emit(event, data);
}

/* Emit to a specific user by userId */
function emitToUser(userId, event, data) {
  if (_io) _io.to(`user_${userId}`).emit(event, data);
}

module.exports = { setIO, emitToAll, emitToAdmins, emitToUser };
