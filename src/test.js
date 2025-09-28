// test.js
// Usage: node test.js
const axios = require('axios');

const BASE = 'http://localhost:3000';
const seatId = 5;

// simulate several clients trying to lock the same seat simultaneously
async function tryLocksConcurrently() {
  const clients = ['alice', 'bob', 'carol', 'dave', 'eve'];
  const promises = clients.map((user) =>
    axios.post(`${BASE}/lock/${seatId}`, { userId: user })
      .then(r => ({ user, status: r.status, data: r.data }))
      .catch(err => {
        const code = err.response ? err.response.status : null;
        const data = err.response ? err.response.data : { message: err.message };
        return { user, status: code, data };
      })
  );

  const results = await Promise.all(promises);
  console.log('Concurrent lock attempts results:');
  results.forEach(r => {
    console.log(`${r.user}: ${r.status} -> ${JSON.stringify(r.data)}`);
  });
}

// after locking, try confirming with the locker and with another user
async function confirmTest() {
  // first, lock by 'alice'
  await axios.post(`${BASE}/release/${seatId}`).catch(()=>{});
  const lockResp = await axios.post(`${BASE}/lock/${seatId}`, { userId: 'alice' });
  console.log('Lock response:', lockResp.data);

  // attempt confirm by another user 'bob'
  const bobConfirm = await axios.post(`${BASE}/confirm/${seatId}`, { userId: 'bob' })
    .then(r => ({ ok: true, status: r.status, data: r.data }))
    .catch(e => ({ ok: false, status: e.response ? e.response.status : null, data: e.response ? e.response.data : e.message }));
  console.log("Bob's confirm attempt:", bobConfirm);

  // confirm by alice (should succeed)
  const aliceConfirm = await axios.post(`${BASE}/confirm/${seatId}`, { userId: 'alice' })
    .then(r => ({ ok: true, status: r.status, data: r.data }))
    .catch(e => ({ ok: false, status: e.response ? e.response.status : null, data: e.response ? e.response.data : e.message }));
  console.log("Alice's confirm attempt:", aliceConfirm);
}

(async () => {
  console.log('== Concurrent lock attempts ==');
  await tryLocksConcurrently();
  console.log('\n== Confirm test ==');
  await confirmTest();
})();
