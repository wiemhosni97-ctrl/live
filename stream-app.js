// متغيرات عامة
let localStream;
let peer;
let peerId;
let connections = {};
let currentMode = 'broadcaster';
let isBroadcasting = false;
let roomCode = '';
let chatMessages = [];
let viewerChatMessages = [];

// تهيئة التطبيق
window.addEventListener('load', initializeApp);

async function initializeApp() {
    // إنشاء اتصال PeerJS
    peer = new Peer({
        config: {
            iceServers: [
                { urls: ['stun:stun.l.google.com:19302'] },
                { urls: ['stun:stun1.l.google.com:19302'] }
            ]
        }
    });

    peer.on('open', function(id) {
        peerId = id;
        roomCode = generateRoomCode();
        document.getElementById('roomId').textContent = roomCode;
        console.log('معرف البث:', peerId);
    });

    peer.on('connection', handleConnection);
    peer.on('call', handleCall);
    peer.on('error', function(err) {
        console.error('خطأ PeerJS:', err);
        updateStatus('خطأ في الاتصال: ' + err.type, 'error');
    });

    // طلب الوصول للكاميرا والميكروفون
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ 
            video: { width: 1280, height: 720 },
            audio: true 
        });
        document.getElementById('localVideo').srcObject = localStream;
        updateStatus('جاهز للبث ✓', 'connected');
    } catch (error) {
        console.error('خطأ الكاميرا:', error);
        updateStatus('خطأ: لا يمكن الوصول للكاميرا', 'error');
    }
}

function switchMode(mode) {
    currentMode = mode;
    document.querySelectorAll('.content').forEach(el => el.classList.remove('active'));
    document.getElementById(mode).classList.add('active');
    document.querySelectorAll('.mode-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
}

async function startBroadcast() {
    if (!localStream) {
        updateStatus('الكاميرا غير متوفرة', 'error');
        return;
    }

    isBroadcasting = true;
    updateStatus('البث مباشر 🔴', 'connected');
    document.querySelector('#broadcaster .control-btn').disabled = true;
    
    addChatMessage('البث بدأ الآن', true);
}

function stopBroadcast() {
    isBroadcasting = false;
    updateStatus('البث متوقف', 'connecting');
    document.querySelector('#broadcaster .control-btn').disabled = false;
    
    // إغلاق جميع الاتصالات
    Object.values(connections).forEach(conn => conn.close());
    connections = {};
    
    addChatMessage('البث انتهى', true);
    document.getElementById('viewersCount').textContent = 'عدد المشاهدين: 0';
}

function toggleVideo() {
    localStream.getVideoTracks().forEach(track => {
        track.enabled = !track.enabled;
    });
    const btn = event.target;
    btn.textContent = localStream.getVideoTracks()[0].enabled ? '🎥 إيقاف الفيديو' : '🎥 تشغيل الفيديو';
}

function toggleAudio() {
    localStream.getAudioTracks().forEach(track => {
        track.enabled = !track.enabled;
    });
    const btn = event.target;
    btn.textContent = localStream.getAudioTracks()[0].enabled ? '🎙️ إيقاف الصوت' : '🎙️ تشغيل الصوت';
}

function copyRoomId() {
    const roomId = document.getElementById('roomId').textContent;
    navigator.clipboard.writeText(roomId).then(() => {
        alert('تم نسخ رابط البث: ' + roomId);
    });
}

async function joinStream() {
    const roomCode = document.getElementById('roomCodeInput').value.trim();
    
    if (!roomCode) {
        alert('أدخل رابط البث');
        return;
    }

    document.getElementById('viewerStatus').style.display = 'block';
    document.getElementById('viewerStatus').textContent = 'جاري الاتصال بالبث...';
    document.getElementById('viewerStatus').className = 'status connecting';

    // محاكاة الاتصال
    setTimeout(() => {
        document.getElementById('viewerStatus').textContent = 'متصل بالبث ✓';
        document.getElementById('viewerStatus').className = 'status connected';
        document.getElementById('viewerVideoContainer').style.display = 'block';
        document.getElementById('viewerChat').style.display = 'flex';
        
        // يمكنك استبدال هذا بـ stream حقيقي من PeerJS
        startMockStream();
        addViewerChatMessage('انضممت للبث', true);
    }, 1500);
}

function startMockStream() {
    // هذا نموذج توضيحي - يمكنك استبدال بـ stream حقيقي
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    
    // رسم خلفية زرقاء مع نص
    ctx.fillStyle = '#667eea';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🎥 البث المباشر', canvas.width / 2, canvas.height / 2);
    
    const stream = canvas.captureStream(30);
    document.getElementById('remoteVideo').srcObject = stream;
}

function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    
    if (message) {
        addChatMessage(message, true);
        
        // إرسال الرسالة للمشاهدين
        Object.values(connections).forEach(conn => {
            if (conn.open) {
                conn.send({
                    type: 'message',
                    text: message,
                    from: 'المُبث'
                });
            }
        });
        
        input.value = '';
    }
}

function sendViewerMessage() {
    const input = document.getElementById('viewerChatInput');
    const message = input.value.trim();
    
    if (message) {
        addViewerChatMessage(message, true);
        input.value = '';
    }
}

function addChatMessage(message, isOwn = false) {
    const container = document.getElementById('chatMessages');
    const messageEl = document.createElement('div');
    messageEl.className = 'message' + (isOwn ? ' own' : '');
    messageEl.textContent = message;
    container.appendChild(messageEl);
    container.scrollTop = container.scrollHeight;
}

function addViewerChatMessage(message, isOwn = false) {
    const container = document.getElementById('viewerChatMessages');
    const messageEl = document.createElement('div');
    messageEl.className = 'message' + (isOwn ? ' own' : '');
    messageEl.textContent = message;
    container.appendChild(messageEl);
    container.scrollTop = container.scrollHeight;
}

function handleConnection(conn) {
    connections[conn.id] = conn;
    updateViewersCount();
    
    conn.on('data', function(data) {
        if (data.type === 'message') {
            addChatMessage(data.text, false);
        }
    });
    
    conn.on('close', function() {
        delete connections[conn.id];
        updateViewersCount();
    });
}

function handleCall(call) {
    call.answer(localStream);
    call.on('stream', function(remoteStream) {
        document.getElementById('remoteVideo').srcObject = remoteStream;
    });
}

function updateViewersCount() {
    const count = Object.keys(connections).length;
    document.getElementById('viewersCount').textContent = `عدد المشاهدين: ${count}`;
}

function updateStatus(message, status) {
    const statusEl = document.getElementById('status');
    statusEl.textContent = message;
    statusEl.className = `status ${status}`;
}

function generateRoomCode() {
    return 'room_' + Math.random().toString(36).substr(2, 9).toUpperCase();
}

// التنظيف عند إغلاق الصفحة
window.addEventListener('beforeunload', function() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    if (peer) {
        peer.destroy();
    }
});
