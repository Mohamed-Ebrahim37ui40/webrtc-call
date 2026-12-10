(() => {
  'use strict';

  // ========== DOM ==========
  const $ = (sel) => document.querySelector(sel);
  const loader = $('#loader');
  const homeScreen = $('#home-screen');
  const callScreen = $('#call-screen');
  const userNameInput = $('#user-name');
  const joinIdInput = $('#join-id');
  const btnCreate = $('#btn-create');
  const btnJoin = $('#btn-join');
  const myIdBox = $('#my-id-box');
  const myPeerIdEl = $('#my-peer-id');
  const btnCopyId = $('#btn-copy-id');
  const btnShareLink = $('#btn-share-link');
  const localVideo = $('#local-video');
  const remoteVideo = $('#remote-video');
  const remotePlaceholder = $('#remote-placeholder');
  const remoteNameEl = $('#remote-name');
  const callStatus = $('#call-status');
  const callTimer = $('#call-timer');
  const btnMute = $('#btn-mute');
  const btnCamera = $('#btn-camera');
  const btnHangup = $('#btn-hangup');
  const btnSwitchCam = $('#btn-switch-cam');
  const installBanner = $('#install-banner');
  const btnInstall = $('#btn-install');
  const btnDismissInstall = $('#btn-dismiss-install');
  const toastEl = $('#toast');

  // ========== State ==========
  let peer = null;
  let localStream = null;
  let currentCall = null;
  let isMuted = false;
  let isCameraOff = false;
  let facingMode = 'user';
  let timerInterval = null;
  let callSeconds = 0;
  let deferredPrompt = null;
  let myName = '';

  // ========== Utils ==========
  function showToast(msg, duration = 2500) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    setTimeout(() => toastEl.classList.add('hidden'), duration);
  }

  function getShareUrl(id) {
    const url = new URL(window.location.href);
    url.searchParams.set('id', id);
    // clean other params if any
    return url.toString().split('#')[0];
  }

  function extractId(input) {
    if (!input) return '';
    input = input.trim();
    try {
      const u = new URL(input);
      return u.searchParams.get('id') || input;
    } catch {
      // not a url
      const match = input.match(/[?&]id=([a-zA-Z0-9_-]+)/);
      return match ? match[1] : input;
    }
  }

  // ========== Media ==========
  async function getMedia(facing = 'user') {
    const constraints = {
      audio: true,
      video: {
        facingMode: facing,
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      return stream;
    } catch (err) {
      console.error(err);
      // try audio only
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (e2) {
        throw new Error('لا يمكن الوصول إلى الكاميرا أو الميكروفون. تأكد من منح الأذونات.');
      }
    }
  }

  function stopStream(stream) {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
    }
  }

  // ========== Peer ==========
  function initPeer() {
    return new Promise((resolve, reject) => {
      peer = new Peer({
        debug: 1,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' }
          ]
        }
      });

      peer.on('open', (id) => {
        console.log('Peer ready:', id);
        resolve(id);
      });

      peer.on('error', (err) => {
        console.error('Peer error:', err);
        if (err.type === 'peer-unavailable') {
          showToast('الطرف الآخر غير متصل أو الكود غير صحيح');
        } else if (err.type === 'network') {
          showToast('مشكلة في الاتصال بالإنترنت');
        } else {
          showToast('حدث خطأ: ' + (err.message || err.type));
        }
      });

      peer.on('disconnected', () => {
        console.log('Peer disconnected, trying reconnect...');
        peer.reconnect();
      });

      peer.on('call', async (call) => {
        // Incoming call
        if (currentCall) {
          call.close();
          return;
        }
        try {
          if (!localStream) {
            localStream = await getMedia(facingMode);
            localVideo.srcObject = localStream;
          }
          call.answer(localStream);
          setupCall(call, 'incoming');
        } catch (e) {
          showToast(e.message);
          call.close();
        }
      });
    });
  }

  function setupCall(call, direction) {
    currentCall = call;
    callStatus.textContent = direction === 'incoming' ? 'تم الاتصال' : 'جاري الاتصال...';

    call.on('stream', (remoteStream) => {
      remoteVideo.srcObject = remoteStream;
      remotePlaceholder.classList.add('hidden');
      callStatus.textContent = 'متصل';
      startTimer();
    });

    call.on('close', () => {
      endCallUI();
    });

    call.on('error', (err) => {
      console.error('Call error', err);
      showToast('انقطع الاتصال');
      endCallUI();
    });

    // switch to call screen
    homeScreen.classList.add('hidden');
    callScreen.classList.remove('hidden');
  }

  function startTimer() {
    callSeconds = 0;
    callTimer.classList.remove('hidden');
    callTimer.textContent = '00:00';
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      callSeconds++;
      const m = String(Math.floor(callSeconds / 60)).padStart(2, '0');
      const s = String(callSeconds % 60).padStart(2, '0');
      callTimer.textContent = `${m}:${s}`;
    }, 1000);
  }

  function endCallUI() {
    clearInterval(timerInterval);
    timerInterval = null;
    if (currentCall) {
      try { currentCall.close(); } catch (_) {}
      currentCall = null;
    }
    remoteVideo.srcObject = null;
    remotePlaceholder.classList.remove('hidden');
    remoteNameEl.textContent = 'في انتظار الطرف الآخر...';
    callStatus.textContent = 'انتهت المكالمة';
    callTimer.classList.add('hidden');

    // reset controls
    isMuted = false;
    isCameraOff = false;
    updateMuteUI();
    updateCameraUI();

    // back to home after short delay
    setTimeout(() => {
      callScreen.classList.add('hidden');
      homeScreen.classList.remove('hidden');
      if (peer && peer.id) {
        myIdBox.classList.remove('hidden');
        myPeerIdEl.textContent = peer.id;
      }
    }, 1200);
  }

  // ========== Actions ==========
  async function createCall() {
    myName = userNameInput.value.trim() || 'مستخدم';
    btnCreate.disabled = true;
    try {
      if (!localStream) {
        localStream = await getMedia(facingMode);
        localVideo.srcObject = localStream;
      }
      if (!peer) {
        const id = await initPeer();
        myPeerIdEl.textContent = id;
        myIdBox.classList.remove('hidden');
        showToast('تم إنشاء المكالمة — شارك الكود أو الرابط');
      } else {
        myIdBox.classList.remove('hidden');
      }
    } catch (e) {
      showToast(e.message || 'فشل في بدء المكالمة');
    } finally {
      btnCreate.disabled = false;
    }
  }

  async function joinCall() {
    const raw = joinIdInput.value.trim();
    const targetId = extractId(raw);
    if (!targetId) {
      showToast('أدخل كود المكالمة أو الرابط');
      return;
    }
    if (peer && targetId === peer.id) {
      showToast('لا يمكن الاتصال بنفسك');
      return;
    }

    myName = userNameInput.value.trim() || 'مستخدم';
    btnJoin.disabled = true;
    try {
      if (!localStream) {
        localStream = await getMedia(facingMode);
        localVideo.srcObject = localStream;
      }
      if (!peer) {
        await initPeer();
      }
      const call = peer.call(targetId, localStream, {
        metadata: { name: myName }
      });
      if (!call) {
        throw new Error('فشل إنشاء الاتصال');
      }
      setupCall(call, 'outgoing');
    } catch (e) {
      showToast(e.message || 'فشل الانضمام');
    } finally {
      btnJoin.disabled = false;
    }
  }

  function hangup() {
    endCallUI();
  }

  function toggleMute() {
    if (!localStream) return;
    isMuted = !isMuted;
    localStream.getAudioTracks().forEach(t => { t.enabled = !isMuted; });
    updateMuteUI();
  }

  function updateMuteUI() {
    const mic = btnMute.querySelector('.icon-mic');
    const micOff = btnMute.querySelector('.icon-mic-off');
    if (isMuted) {
      mic.classList.add('hidden');
      micOff.classList.remove('hidden');
      btnMute.classList.add('active');
    } else {
      mic.classList.remove('hidden');
      micOff.classList.add('hidden');
      btnMute.classList.remove('active');
    }
  }

  function toggleCamera() {
    if (!localStream) return;
    isCameraOff = !isCameraOff;
    localStream.getVideoTracks().forEach(t => { t.enabled = !isCameraOff; });
    updateCameraUI();
  }

  function updateCameraUI() {
    const cam = btnCamera.querySelector('.icon-cam');
    const camOff = btnCamera.querySelector('.icon-cam-off');
    if (isCameraOff) {
      cam.classList.add('hidden');
      camOff.classList.remove('hidden');
      btnCamera.classList.add('active');
    } else {
      cam.classList.remove('hidden');
      camOff.classList.add('hidden');
      btnCamera.classList.remove('active');
    }
  }

  async function switchCamera() {
    if (!localStream || !navigator.mediaDevices) return;
    const videoTrack = localStream.getVideoTracks()[0];
    if (!videoTrack) return;

    facingMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode }
      });
      const newTrack = newStream.getVideoTracks()[0];
      const sender = currentCall && currentCall.peerConnection
        ? currentCall.peerConnection.getSenders().find(s => s.track && s.track.kind === 'video')
        : null;
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
      videoTrack.stop();
      localStream.removeTrack(videoTrack);
      localStream.addTrack(newTrack);
      localVideo.srcObject = localStream;
      newStream.getTracks().forEach(t => { if (t !== newTrack) t.stop(); });
    } catch (e) {
      console.error(e);
      showToast('تعذر تبديل الكاميرا');
      facingMode = facingMode === 'user' ? 'environment' : 'user'; // revert
    }
  }

  // ========== Share / Copy ==========
  function copyId() {
    const id = myPeerIdEl.textContent;
    if (!id || id === '...') return;
    navigator.clipboard.writeText(id).then(() => {
      showToast('تم نسخ الكود');
    }).catch(() => {
      showToast('انسخ يدوياً: ' + id);
    });
  }

  async function shareLink() {
    const id = myPeerIdEl.textContent;
    if (!id || id === '...') return;
    const url = getShareUrl(id);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'انضم لمكالمتي',
          text: `انضم إليّ في مكالمة فيديو — الكود: ${id}`,
          url
        });
      } catch (_) {}
    } else {
      navigator.clipboard.writeText(url).then(() => {
        showToast('تم نسخ رابط المشاركة');
      });
    }
  }

  // ========== PWA Install ==========
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBanner.classList.remove('hidden');
  });

  btnInstall.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      installBanner.classList.add('hidden');
    }
    deferredPrompt = null;
  });

  btnDismissInstall.addEventListener('click', () => {
    installBanner.classList.add('hidden');
  });

  // ========== Events ==========
  btnCreate.addEventListener('click', createCall);
  btnJoin.addEventListener('click', joinCall);
  btnHangup.addEventListener('click', hangup);
  btnMute.addEventListener('click', toggleMute);
  btnCamera.addEventListener('click', toggleCamera);
  btnSwitchCam.addEventListener('click', switchCamera);
  btnCopyId.addEventListener('click', copyId);
  btnShareLink.addEventListener('click', shareLink);

  joinIdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinCall();
  });
  userNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') createCall();
  });

  // ========== Init ==========
  async function boot() {
    // restore name
    const saved = localStorage.getItem('vc-name');
    if (saved) userNameInput.value = saved;
    userNameInput.addEventListener('change', () => {
      localStorage.setItem('vc-name', userNameInput.value.trim());
    });

    // check URL for join
    const params = new URLSearchParams(window.location.search);
    const joinFromUrl = params.get('id');
    if (joinFromUrl) {
      joinIdInput.value = joinFromUrl;
    }

    // register SW
    if ('serviceWorker' in navigator) {
      try {
        await navigator.serviceWorker.register('./sw.js');
      } catch (e) {
        console.warn('SW registration failed', e);
      }
    }

    loader.classList.add('hidden');
    homeScreen.classList.remove('hidden');

    // auto focus
    if (joinFromUrl) {
      // wait a bit then offer join
      setTimeout(() => {
        if (confirm('هل تريد الانضمام إلى هذه المكالمة؟')) {
          joinCall();
        }
      }, 400);
    }
  }

  // cleanup on leave
  window.addEventListener('beforeunload', () => {
    if (currentCall) currentCall.close();
    stopStream(localStream);
    if (peer) peer.destroy();
  });

  boot();
})();
