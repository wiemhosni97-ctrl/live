const express = require('express');
const http = require('http');
const socketIO = require('socket.io');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIO(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

app.use(cors());
app.use(express.static('.'));

// متغيرات البث
let broadcasterSocket = null;
let viewers = new Map();
let broadcastActive = false;

io.on('connection', (socket) => {
    console.log('مستخدم جديد متصل:', socket.id);

    // عندما يرغب شخص في البث
    socket.on('start-broadcast', (data) => {
        if (broadcasterSocket) {
            socket.emit('error', 'بث آخر جاري بالفعل');
            return;
        }
        
        broadcasterSocket = socket;
        broadcastActive = true;
        console.log('بث بدأ:', socket.id);
        
        // إخبار الجميع أن البث بدأ
        io.emit('broadcast-started', {
            broadcasterId: socket.id,
            broadcasterName: data.name
        });
        
        socket.emit('broadcast-status', 'جاري البث 🔴');
    });

    // استقبال إطار الفيديو من المُبث
    socket.on('video-frame', (frame) => {
        if (socket.id === broadcasterSocket?.id) {
            // إرسال الإطار لجميع المشاهدين
            socket.broadcast.emit('video-frame', frame);
        }
    });

    // استقبال الصوت من المُبث
    socket.on('audio-chunk', (chunk) => {
        if (socket.id === broadcasterSocket?.id) {
            socket.broadcast.emit('audio-chunk', chunk);
        }
    });

    // انضمام مشاهد
    socket.on('join-broadcast', (viewer) => {
        if (!broadcasterSocket) {
            socket.emit('error', 'لا يوجد بث نشط حالياً');
            return;
        }

        viewers.set(socket.id, {
            id: socket.id,
            name: viewer.name,
            joinedAt: new Date()
        });

        console.log('مشاهد انضم:', socket.id, `(العدد: ${viewers.size})`);
        
        // إخبار المُبث بعدد المشاهدين
        if (broadcasterSocket) {
            broadcasterSocket.emit('viewers-count', viewers.size);
        }

        // إخطار الجميع بانضمام المشاهد
        io.emit('viewer-joined', viewer.name);

        socket.emit('broadcast-info', {
            status: 'متصل',
            viewersCount: viewers.size
        });
    });

    // رسائل الدردشة
    socket.on('chat-message', (data) => {
        const sender = data.sender || 'مجهول';
        const message = {
            sender: sender,
            text: data.text,
            timestamp: new Date(),
            isFromBroadcaster: socket.id === broadcasterSocket?.id
        };

        console.log(`رسالة من ${sender}: ${data.text}`);
        
        // إرسال الرسالة للجميع
        io.emit('chat-message', message);
    });

    // مؤشر الكتابة
    socket.on('typing', (data) => {
        socket.broadcast.emit('typing', data);
    });

    // إيقاف البث
    socket.on('stop-broadcast', () => {
        if (socket.id === broadcasterSocket?.id) {
            broadcasterSocket = null;
            broadcastActive = false;
            viewers.clear();
            
            console.log('البث توقف');
            io.emit('broadcast-stopped');
        }
    });

    // قطع الاتصال
    socket.on('disconnect', () => {
        console.log('مستخدم قطع الاتصال:', socket.id);

        // إذا كان المُبث من انقطع
        if (socket.id === broadcasterSocket?.id) {
            broadcasterSocket = null;
            broadcastActive = false;
            viewers.clear();
            io.emit('broadcast-stopped');
            console.log('البث انقطع');
        } 
        // إذا كان مشاهد
        else if (viewers.has(socket.id)) {
            const viewerName = viewers.get(socket.id).name;
            viewers.delete(socket.id);
            if (broadcasterSocket) {
                broadcasterSocket.emit('viewers-count', viewers.size);
            }
            // إخطار الجميع بمغادرة المشاهد
            io.emit('viewer-left', viewerName);
            console.log(`مشاهد غادر (الباقي: ${viewers.size})`);
        }
    });

    // الحصول على معلومات البث الحالي
    socket.on('get-broadcast-info', () => {
        if (broadcasterSocket) {
            socket.emit('broadcast-info', {
                active: true,
                viewersCount: viewers.size,
                broadcasterId: broadcasterSocket.id
            });
        } else {
            socket.emit('broadcast-info', {
                active: false,
                viewersCount: 0
            });
        }
    });
});

// نقطة النهاية للحصول على حالة البث
app.get('/api/broadcast-status', (req, res) => {
    res.json({
        active: broadcastActive,
        viewersCount: viewers.size,
        hasActiveBroadcaster: broadcasterSocket !== null
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 الخادم يعمل على: http://localhost:${PORT}`);
    console.log(`📡 موقع البث المباشر جاهز للاستخدام`);
});
