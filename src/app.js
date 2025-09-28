// app.js
const express = require('express');
const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const LOCK_TTL_MS = 60 * 1000; // 1 minute

// In-memory seat store.
// Each seat: { status: 'available' | 'locked' | 'booked', lockedBy?: string, lockExpiresAt?: number, _timer?: Timeout }
const seats = {};

// initialize 10 seats for demo
for (let i = 1; i <= 10; i++) {
  seats[i] = { status: 'available' };
}

// Helper: safely lock a seat (synchronous check-and-set)
function lockSeatSync(seatId, lockerId = 'unknown') {
  const seat = seats[seatId];
  if (!seat) return { ok: false, code: 404, message: `Seat ${seatId} does not exist` };

  // If seat is booked -> cannot lock
  if (seat.status === 'booked') {
    return { ok: false, code: 400, message: `Seat is already booked` };
  }

  // If seat is locked -> cannot lock
  if (seat.status === 'locked') {
    // check if lock expired (a guard in case timer didn't clear properly)
    const now = Date.now();
    if (seat.lockExpiresAt && seat.lockExpiresAt <= now) {
      // treat as expired and proceed to re-lock
      clearTimeout(seat._timer);
    } else {
      return { ok: false, code: 400, message: `Seat is already locked` };
    }
  }

  // Now set lock
  seat.status = 'locked';
  seat.lockedBy = lockerId;
  seat.lockExpiresAt = Date.now() + LOCK_TTL_MS;

  // Clear any previous timer if present
  if (seat._timer) {
    clearTimeout(seat._timer);
  }

  // Auto-release when TTL expires
  seat._timer = setTimeout(() => {
    // Only clear if still locked and lock hasn't been confirmed
    const s = seats[seatId];
    if (s && s.status === 'locked' && s.lockExpiresAt && s.lockExpiresAt <= Date.now()) {
      s.status = 'available';
      delete s.lockedBy;
      delete s.lockExpiresAt;
      if (s._timer) {
        clearTimeout(s._timer);
        delete s._timer;
      }
      console.log(`Auto-release: seat ${seatId} is now available`);
    }
  }, LOCK_TTL_MS);

  return { ok: true, code: 200, message: `Seat ${seatId} locked successfully. Confirm within ${LOCK_TTL_MS / 1000} seconds.` };
}

// GET /seats -> list seat states
app.get('/seats', (req, res) => {
  // Return a simplified view without timers
  const view = {};
  for (const id in seats) {
    const s = seats[id];
    view[id] = {
      status: s.status,
      ...(s.status === 'locked' ? { lockedBy: s.lockedBy, lockExpiresAt: s.lockExpiresAt } : {}),
    };
  }
  res.json(view);
});

// POST /lock/:id -> attempt to lock
app.post('/lock/:id', (req, res) => {
  const seatId = req.params.id;
  // optional locker id from request body or header
  const lockerId = req.body && req.body.userId ? req.body.userId : (req.get('X-User-Id') || 'anonymous');

  const result = lockSeatSync(seatId, lockerId);
  if (!result.ok) {
    return res.status(result.code).json({ message: result.message });
  }
  return res.status(200).json({ message: result.message });
});

// POST /confirm/:id -> confirm a locked seat and mark booked
app.post('/confirm/:id', (req, res) => {
  const seatId = req.params.id;
  const userId = req.body && req.body.userId ? req.body.userId : (req.get('X-User-Id') || 'anonymous');

  const seat = seats[seatId];
  if (!seat) {
    return res.status(404).json({ message: `Seat ${seatId} does not exist` });
  }

  if (seat.status !== 'locked') {
    return res.status(400).json({ message: `Seat is not locked and cannot be booked` });
  }

  // Verify lock hasn't expired
  if (seat.lockExpiresAt && seat.lockExpiresAt <= Date.now()) {
    // treat as expired
    clearTimeout(seat._timer);
    seat.status = 'available';
    delete seat.lockedBy;
    delete seat.lockExpiresAt;
    delete seat._timer;
    return res.status(400).json({ message: `Lock expired; cannot confirm` });
  }

  // Optional: ensure only locker can confirm
  // If you want that behavior, uncomment this block:
  // if (seat.lockedBy !== userId) {
  //   return res.status(403).json({ message: `Seat locked by another user` });
  // }

  // Mark booked
  seat.status = 'booked';
  delete seat.lockExpiresAt;
  if (seat._timer) {
    clearTimeout(seat._timer);
    delete seat._timer;
  }
  // keep lockedBy if you want it, otherwise remove:
  // delete seat.lockedBy;

  return res.status(200).json({ message: `Seat ${seatId} booked successfully!` });
});

// POST /release/:id -> manual release (useful for tests)
app.post('/release/:id', (req, res) => {
  const seatId = req.params.id;
  const seat = seats[seatId];
  if (!seat) return res.status(404).json({ message: `Seat ${seatId} does not exist` });
  if (seat._timer) {
    clearTimeout(seat._timer);
    delete seat._timer;
  }
  seat.status = 'available';
  delete seat.lockedBy;
  delete seat.lockExpiresAt;
  return res.status(200).json({ message: `Seat ${seatId} released and now available` });
});

// Start server
app.listen(PORT, () => {
  console.log(`Ticket booking API listening at http://localhost:${PORT}`);
});
