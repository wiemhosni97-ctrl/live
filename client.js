// متغيرات عامة
let socket;
let localStream;
let isBroadcasting = false;
let isViewing = false;
let mediaRecorder;
let liveStreamCanvas;
let canvasContext;

// الاتصال بالخادم
window.addEventListener('DOMContentLoaded', () => {
    socket = io();

    // عندما يتصل بالخادم
    socket.on('connect', () => {
        console.log('متصل بالخادم:', socket.id);
        checkBroadcastStatus();
    });

    // استقبال الرسائل
    socket.on('chat-message', (message) => {
        addChatMessage(message.sender, message.text, message.isFromBroadcaster);
    });

    // مؤشر أن شخص يكتب
    socket.on('typing', (data) => {
        showTypingIndicator(data.sender);
    });

    // البث بدأ
    socket.on('broadcast-started', (data) => {
        updateBroadcastStatus(true, data.broadcasterName);
        addChatMessage('النظام', `🎬 ${data.broadcasterName} بدأ البث مباشراً الآن!`, false, true);
        if (!isBroadcasting) playNotificationSound();
    });

    // البث توقف
    socket.on('broadcast-stopped', () => {
        updateBroadcastStatus(false);
        addChatMessage('النظام', '⏹️ البث انتهى', false, true);
        stopViewerStream();
    });

    // تحديث عدد المشاهدين
    socket.on('viewers-count', (count) => {
        document.getElementById('viewersCount').textContent = count;
        // تنبيه إلى المُبث بالمشاهدين الجدد
        if (isBroadcasting && count > 0) {
            const prevCount = parseInt(document.getElementById('viewersCount').textContent) || 0;
        }
    });

    // مشاهد جديد انضم
    socket.on('viewer-joined', (viewerName) => {
        addChatMessage('النظام', `✅ ${viewerName} انضم لمشاهدة البث`, false, true);
    });

    // مشاهد غادر
    socket.on('viewer-left', (viewerName) => {
        addChatMessage('النظام', `👋 ${viewerName} غادر البث`, false, true);
    });

    // حالة البث
    socket.on('broadcast-info', (info) => {
        if (info.active) {
            updateBroadcastStatus(true);
            document.getElementById('viewersCount').textContent = info.viewersCount;
        } else {
            updateBroadcastStatus(false);
        }
    });

    // الأخطاء
    socket.on('error', (message) => {
        alert('خطأ: ' + message);
    });

    // قطع الاتصال
    socket.on('disconnect', () => {
        console.log('قطع الاتصال بالخادم');
    });
});

// فحص حالة البث
function checkBroadcastStatus() {
    socket.emit('get-broadcast-info');
}

// بدء البث
async function startBroadcast() {
    try {
        // طلب الكاميرا والميكروفون
        localStream = await navigator.mediaDevices.getUserMedia({
            video: { width: 1280, height: 720 },
            audio: true
        });

        // عرض الفيديو المباشر
        const videoContainer = document.getElementById('videoContainer');
        videoContainer.innerHTML = '';
        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsinline = true;
        video.style.transform = 'scaleX(-1)';
        video.srcObject = localStream;
        videoContainer.appendChild(video);

        // تحديث الواجهة
        document.getElementById('controlSection').style.display = 'block';
        document.getElementById('joinSection').style.display = 'none';
        document.getElementById('toggleVideoBtn').style.display = 'inline-block';
        document.getElementById('toggleAudioBtn').style.display = 'inline-block';
        document.getElementById('stopBtn').style.display = 'inline-block';
        document.querySelector('#controlSection .btn-primary').style.display = 'none';

        isBroadcasting = true;

        // إخبار الخادم بدء البث
        socket.emit('start-broadcast', {
            name: document.getElementById('broadcasterName').value || 'المُبث'
        });

        // بدء إرسال إطارات الفيديو
        startSendingFrames();

        addChatMessage('النظام', 'تم بدء البث بنجاح ✓', false, true);

    } catch (error) {
        console.error('خطأ الكاميرا:', error);
        alert('خطأ: تأكد من السماح للموقع بالوصول للكاميرا والميكروفون');
    }
}

// إيقاف البث
function stopBroadcast() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }

    isBroadcasting = false;
    socket.emit('stop-broadcast');

    // إعادة تعيين الواجهة
    document.getElementById('videoContainer').innerHTML = '<div class="video-placeholder"><div>🎬 في انتظار البث...</div></div>';
    document.getElementById('controlSection').style.display = 'none';
    document.getElementById('joinSection').style.display = 'block';
    document.getElementById('toggleVideoBtn').style.display = 'none';
    document.getElementById('toggleAudioBtn').style.display = 'none';
    document.getElementById('stopBtn').style.display = 'none';
    document.querySelector('#controlSection .btn-primary').style.display = 'block';
}

// تبديل الفيديو
function toggleVideo() {
    const tracks = localStream.getVideoTracks();
    if (tracks.length > 0) {
        tracks[0].enabled = !tracks[0].enabled;
        const btn = document.getElementById('toggleVideoBtn');
        btn.textContent = tracks[0].enabled ? '📹 إيقاف الفيديو' : '📹 تشغيل الفيديو';
    }
}

// تبديل الصوت
function toggleAudio() {
    const tracks = localStream.getAudioTracks();
    if (tracks.length > 0) {
        tracks[0].enabled = !tracks[0].enabled;
        const btn = document.getElementById('toggleAudioBtn');
        btn.textContent = tracks[0].enabled ? '🎤 إيقاف الصوت' : '🎤 تشغيل الصوت';
    }
}

// إرسال إطارات الفيديو
function startSendingFrames() {
    const videoElement = document.querySelector('#videoContainer video');
    if (!videoElement) return;

    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');

    // إرسال إطار كل 100 ميلي ثانية (10 إطارات في الثانية)
    setInterval(() => {
        if (isBroadcasting && videoElement) {
            try {
                ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);
                canvas.toBlob((blob) => {
                    if (blob && socket) {
                        const reader = new FileReader();
                        reader.readAsArrayBuffer(blob);
                        reader.onload = () => {
                            socket.emit('video-frame', reader.result);
                        };
                    }
                }, 'image/jpeg', 0.6);
            } catch (e) {
                console.error('خطأ في إرسال الإطار:', e);
            }
        }
    }, 100);
}

// انضمام للبث كمشاهد
function joinBroadcast() {
    isViewing = true;
    socket.emit('join-broadcast', {
        name: document.getElementById('viewerName').value || 'مشاهد'
    });

    // تحديث الواجهة
    document.getElementById('joinSection').style.display = 'none';
    document.getElementById('leaveBtn').style.display = 'inline-block';
    document.getElementById('viewersCard').style.display = 'block';

    addChatMessage('النظام', 'انضممت للبث ✓', false, true);
}

// مغادرة البث
function leaveBroadcast() {
    isViewing = false;
    stopViewerStream();

    document.getElementById('joinSection').style.display = 'block';
    document.getElementById('leaveBtn').style.display = 'none';
    document.getElementById('viewersCard').style.display = 'none';

    addChatMessage('النظام', 'غادرت البث', false, true);
}

// إيقاف بث المشاهد
function stopViewerStream() {
    const videoContainer = document.getElementById('videoContainer');
    const video = videoContainer.querySelector('video');
    if (video) {
        video.srcObject = null;
        videoContainer.innerHTML = '<div class="video-placeholder"><div>🎬 في انتظار البث...</div></div>';
    }
}

// إرسال رسالة في الدردشة
function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();

    if (message) {
        if (message.length > 1000) {
            alert('الرسالة طويلة جداً (الحد الأقصى 1000 حرف)');
            return;
        }

        socket.emit('chat-message', {
            sender: isBroadcasting ? 
                (document.getElementById('broadcasterName').value || 'المُبث') :
                (document.getElementById('viewerName').value || 'مشاهد'),
            text: message
        });
        input.value = '';
        input.focus();
    }
}

// إضافة رسالة في الدردشة
function addChatMessage(sender, text, isFromBroadcaster = false, isSystem = false) {
    const chatMessages = document.getElementById('chatMessages');
    const messageEl = document.createElement('div');
    messageEl.className = isSystem ? 'message system' : 'message';
    
    // الحصول على الوقت الحالي
    const now = new Date();
    const timeStr = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });

    if (isSystem) {
        messageEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center;">
                <div class="message-text">${text}</div>
                <span style="font-size: 0.75em; opacity: 0.7; margin-right: 10px;">${timeStr}</span>
            </div>
        `;
    } else {
        const senderBadge = isFromBroadcaster ? '<span style="color: #e74c3c; font-weight: bold;"> 🔴 مُبث</span>' : '';
        const senderIcon = isFromBroadcaster ? '🎙️' : '👤';
        
        messageEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 5px;">
                <div class="message-sender">${senderIcon} ${sender}${senderBadge}</div>
                <span style="font-size: 0.75em; opacity: 0.7;">${timeStr}</span>
            </div>
            <div class="message-text">${escapeHtml(text)}</div>
        `;
    }

    messageEl.style.animation = 'slideIn 0.3s ease-out';
    chatMessages.appendChild(messageEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // تشغيل صوت التنبيه (اختياري)
    if (!isSystem && !isBroadcasting) {
        playNotificationSound();
    }

    // تحديد الحد الأقصى للرسائل المخزنة (150 رسالة)
    if (chatMessages.children.length > 150) {
        chatMessages.removeChild(chatMessages.firstChild);
    }
}

// تجنب XSS
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// تشغيل صوت التنبيه
function playNotificationSound() {
    // صوت تنبيه بسيط باستخدام Web Audio API
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.frequency.value = 800;
    oscillator.type = 'sine';
    
    gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + 0.2);
}

// إخطار عند الكتابة
let lastTypingTime = 0;
function notifyTyping() {
    const now = Date.now();
    if (now - lastTypingTime > 1000) {
        socket.emit('typing', {
            sender: isBroadcasting ? 
                (document.getElementById('broadcasterName').value || 'المُبث') :
                (document.getElementById('viewerName').value || 'مشاهد')
        });
        lastTypingTime = now;
    }
}
let typingTimeout;
function showTypingIndicator(sender) {
    const chatMessages = document.getElementById('chatMessages');
    
    // إزالة مؤشر قديم
    const oldIndicator = chatMessages.querySelector('.typing-indicator');
    if (oldIndicator) {
        oldIndicator.remove();
    }

    // إضافة مؤشر جديد
    const typingEl = document.createElement('div');
    typingEl.className = 'typing-indicator';
    typingEl.innerHTML = `<small>${sender} <span>جاري الكتابة</span><span>.</span><span>.</span><span>.</span></small>`;
    chatMessages.appendChild(typingEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    // إزالة المؤشر بعد 3 ثوانٍ
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
        const indicator = chatMessages.querySelector('.typing-indicator');
        if (indicator) indicator.remove();
    }, 3000);
}

// تحديث حالة البث
function updateBroadcastStatus(isActive, broadcasterName = '') {
    const statusIndicator = document.getElementById('broadcastStatus');
    const statusBadge = document.getElementById('statusBadge');

    if (isActive) {
        statusIndicator.innerHTML = `
            <div class="live-dot"></div>
            <span>بث مباشر: ${broadcasterName}</span>
        `;
        statusBadge.className = 'status-badge online';
        statusBadge.textContent = 'مباشر 🔴';
    } else {
        statusIndicator.innerHTML = '<span>لا يوجد بث نشط</span>';
        statusBadge.className = 'status-badge offline';
        statusBadge.textContent = 'معطّل';
    }
}
