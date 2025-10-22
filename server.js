/*********************************************
 * VoxChain Server - "Plug-and-play" edition
 * with auto-assign of guest usernames
 *********************************************/
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const cors = require('cors');
const bodyParser = require('body-parser');
const fs = require('fs');
const CryptoJS = require('crypto-js');

// For demonstration
const SECRET_KEY = "VOXCHAIN_DEMO_SECRET";

/**************************************************
 * 1) Secure Call Logs
 **************************************************/
const logsPath = './logs.json';
if (!fs.existsSync(logsPath)) {
  const encrypted = CryptoJS.AES.encrypt(JSON.stringify([]), SECRET_KEY).toString();
  fs.writeFileSync(logsPath, encrypted);
}
function readCallLogs() {
  try {
    const encryptedData = fs.readFileSync(logsPath, 'utf8');
    const bytes = CryptoJS.AES.decrypt(encryptedData, SECRET_KEY);
    const decrypted = bytes.toString(CryptoJS.enc.Utf8);
    return JSON.parse(decrypted);
  } catch (err) {
    return [];
  }
}
function writeCallLogs(logs) {
  const encrypted = CryptoJS.AES.encrypt(JSON.stringify(logs), SECRET_KEY).toString();
  fs.writeFileSync(logsPath, encrypted, 'utf8');
}

/**************************************************
 * 3) Decentralized Contact Management (Toy Blockchain)
 **************************************************/
const chainPath = './blockchain.json';
if (!fs.existsSync(chainPath)) {
  // Genesis
  const genesisBlock = createBlock("Genesis Block", "0");
  fs.writeFileSync(chainPath, JSON.stringify([ genesisBlock ], null, 2));
}
function readChain() {
  return JSON.parse(fs.readFileSync(chainPath, 'utf8'));
}
function writeChain(chain) {
  fs.writeFileSync(chainPath, JSON.stringify(chain, null, 2), 'utf8');
}
function createBlock(data, prevHash) {
  const chain = readChain();
  const index = chain.length;
  const timestamp = Date.now();
  const blockString = index + timestamp + JSON.stringify(data) + prevHash;
  const hash = CryptoJS.SHA256(blockString).toString();
  return { index, timestamp, data, prevHash, hash };
}
function addBlock(data) {
  const chain = readChain();
  const latestBlock = chain[chain.length - 1];
  const newBlock = createBlock(data, latestBlock.hash);
  chain.push(newBlock);
  writeChain(chain);
  return newBlock;
}

/**************************************************
 * Express + Socket.IO Setup
 **************************************************/
app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// Endpoints
app.post('/api/addContact', (req, res) => {
  const { name, number } = req.body;
  if (!name || !number) {
    return res.status(400).send("Missing name or number");
  }
  const newBlock = addBlock({ type: "contact", name, number });
  res.json({ success: true, newBlock });
});

app.get('/api/chain', (req, res) => {
  res.json(readChain());
});

app.post('/api/sendPayment', (req, res) => {
  const { from, to, amount } = req.body;
  if (!from || !to || !amount) {
    return res.status(400).send("Missing from/to/amount");
  }
  const newBlock = addBlock({
    type: "payment",
    from,
    to,
    amount,
    timestamp: new Date().toISOString()
  });
  res.json({ success: true, newBlock });
});

app.post('/api/storeTranscription', (req, res) => {
  const { transcript } = req.body;
  if (!transcript) {
    return res.status(400).send("Missing transcript");
  }
  const newBlock = addBlock({
    type: "transcription",
    text: transcript,
    timestamp: new Date().toISOString()
  });
  res.json({ success: true, newBlock });
});

/**************************************************
 * WebRTC Signaling & User Management
 **************************************************/
let connectedUsers = {};

io.on('connection', (socket) => {
  console.log("New client connected:", socket.id);

  // Auto-assign a Guest name if user doesn't choose one
  // Example: "Guest-4912"
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  connectedUsers[socket.id] = { username: `Guest-${randomSuffix}` };
  updateUserList();

  // Let user overwrite their username
  socket.on('set-username', (username) => {
    if (!username) username = connectedUsers[socket.id]?.username || "Anonymous";
    connectedUsers[socket.id].username = username;
    updateUserList();
  });

  function updateUserList() {
    const userList = [];
    for (let id in connectedUsers) {
      userList.push({
        socketId: id,
        username: connectedUsers[id].username
      });
    }
    io.emit('user-list', userList);
  }

  // WebRTC signals
  socket.on('call-user', (data) => {
    // data: { to, offer }
    io.to(data.to).emit('call-made', {
      offer: data.offer,
      caller: socket.id
    });
  });

  socket.on('make-answer', (data) => {
    // data: { to, answer }
    io.to(data.to).emit('answer-made', {
      answer: data.answer,
      caller: socket.id
    });
  });

  socket.on('ice-candidate', (data) => {
    // data: { to, candidate }
    io.to(data.to).emit('ice-candidate', {
      candidate: data.candidate,
      from: socket.id
    });
  });

  // Log calls
  socket.on('log-call', (data) => {
    // data: { from, to }
    const logs = readCallLogs();
    logs.push({
      from: data.from,
      to: data.to,
      timestamp: new Date().toISOString()
    });
    writeCallLogs(logs);
  });

  // On disconnect
  socket.on('disconnect', () => {
    console.log("Client disconnected:", socket.id);
    delete connectedUsers[socket.id];
    updateUserList();
  });
});

const PORT = 3000;
http.listen(PORT, () => {
  console.log(`VoxChain server listening on port ${PORT}`);
});
