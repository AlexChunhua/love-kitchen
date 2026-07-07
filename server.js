const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST', 'PUT', 'DELETE']
    }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.')));

const DATA_FILE = path.join(__dirname, 'data', 'orders.json');

function ensureDataFile() {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(DATA_FILE, JSON.stringify({ orders: [], lastUpdate: Date.now() }, null, 2));
    }
}

function readData() {
    ensureDataFile();
    const content = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(content);
}

function writeData(data) {
    data.lastUpdate = Date.now();
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

let orderData = readData();

function broadcastUpdate() {
    io.emit('order-update', orderData);
}

app.get('/api/orders', (req, res) => {
    res.json(orderData);
});

app.post('/api/orders/add', (req, res) => {
    const { item } = req.body;
    if (!item || !item.id) {
        return res.status(400).json({ error: 'Invalid item data' });
    }

    const existingOrder = orderData.orders.find(o => o.id === item.id);
    if (existingOrder) {
        existingOrder.quantity += 1;
    } else {
        orderData.orders.push({ ...item, quantity: 1 });
    }

    writeData(orderData);
    broadcastUpdate();
    res.json(orderData);
});

app.post('/api/orders/remove', (req, res) => {
    const { itemId } = req.body;
    if (!itemId) {
        return res.status(400).json({ error: 'Item ID required' });
    }

    const index = orderData.orders.findIndex(o => o.id === itemId);
    if (index > -1) {
        if (orderData.orders[index].quantity > 1) {
            orderData.orders[index].quantity -= 1;
        } else {
            orderData.orders.splice(index, 1);
        }
        writeData(orderData);
        broadcastUpdate();
    }

    res.json(orderData);
});

app.post('/api/orders/clear', (req, res) => {
    orderData.orders = [];
    writeData(orderData);
    broadcastUpdate();
    res.json(orderData);
});

app.get('/api/orders/total', (req, res) => {
    const totalQuantity = orderData.orders.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmount = orderData.orders.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.json({
        itemCount: orderData.orders.length,
        totalQuantity,
        totalAmount,
        lastUpdate: orderData.lastUpdate
    });
});

io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    socket.emit('order-update', orderData);

    socket.on('add-order', (item) => {
        const existingOrder = orderData.orders.find(o => o.id === item.id);
        if (existingOrder) {
            existingOrder.quantity += 1;
        } else {
            orderData.orders.push({ ...item, quantity: 1 });
        }
        writeData(orderData);
        broadcastUpdate();
    });

    socket.on('remove-order', (itemId) => {
        const index = orderData.orders.findIndex(o => o.id === itemId);
        if (index > -1) {
            if (orderData.orders[index].quantity > 1) {
                orderData.orders[index].quantity -= 1;
            } else {
                orderData.orders.splice(index, 1);
            }
            writeData(orderData);
            broadcastUpdate();
        }
    });

    socket.on('clear-orders', () => {
        orderData.orders = [];
        writeData(orderData);
        broadcastUpdate();
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, '0.0.0.0', () => {
    const os = require('os');
    const interfaces = os.networkInterfaces();
    const addresses = [];
    
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                addresses.push(iface.address);
            }
        }
    }

    console.log('\n🚀 服务器已启动');
    console.log(`📡 本地访问: http://localhost:${PORT}`);
    console.log(`🌐 局域网访问:`);
    addresses.forEach(addr => {
        console.log(`   http://${addr}:${PORT}`);
    });
    console.log(`\n📱 在其他设备上打开以上地址即可实时同步订单！\n`);
});