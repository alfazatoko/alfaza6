// data.js - Versi Sinkronisasi Real-Time (HP1, HP2, HP3 Sync)

const APP_URL = 'https://script.google.com/macros/s/AKfycbyh6pQznYSWmz1f4snVmwYmAJyVPglybMDZDpUcDdPQ1WVnOU4FwLDWiTfPz2_rOC_m/exec';

const PINS = { "KASIR 01": "1212", "KASIR 02": "2323", "KASIR 03": "3434", "OWNER": "9999" };
const KASIR_NAMES = ["KASIR 01", "KASIR 02", "KASIR 03"];

let db = JSON.parse(localStorage.getItem('alfaza_db')) || {};
KASIR_NAMES.forEach(k => {
    if (!db[k]) db[k] = { bank: 0, cash: 0, tarik: 0, aks: 0, admin: 0, tr: [], ts: [], attendance: {} };
});
if (!db.OWNER) db.OWNER = { bank: 0, cash: 0, tarik: 0, aks: 0, admin: 0, tr: [], ts: [], attendance: {} };

let currentUser = "", currentKasir = null, currentData = null, userRole = "";
let activeCategory = "BANK";
let editId = null;
let transFilter = "all", saldoFilter = "all";

let syncQueue = [];
let isSyncing = false;
let lastSyncTime = 0;
let bgSyncInterval = null;
let deviceId = null;

function getDeviceId() {
    if (deviceId) return deviceId;
    deviceId = localStorage.getItem('alfaza_device_id');
    if (!deviceId) {
        deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substr(2, 8);
        localStorage.setItem('alfaza_device_id', deviceId);
    }
    return deviceId;
}

function generateUniqueId() {
    const timestamp = Date.now();
    const kasirCode = currentKasir ? currentKasir.replace("KASIR ", "") : '00';
    const random = Math.random().toString(36).substr(2, 4).toUpperCase();
    return `${timestamp}-${kasirCode}-${random}`;
}

// ========== PUSH KE SERVER (POST) ==========
function queueSync(type, data) {
    if (!currentKasir) return;
    syncQueue.push({
        type: type,
        data: { ...data, kasir: currentKasir, deviceId: getDeviceId() },
        timestamp: Date.now(),
        retry: 0
    });
    updateSyncStatus();
    // Kirim segera jika online
    if (navigator.onLine && !isSyncing) processSyncQueue();
}

async function processSyncQueue() {
    if (isSyncing || syncQueue.length === 0 || !navigator.onLine) return;
    isSyncing = true;
    updateSyncStatus();

    const itemsToSync = [...syncQueue];
    syncQueue = []; // Kosongkan antrean sementara diproses

    for (const item of itemsToSync) {
        try {
            const response = await fetch(APP_URL, {
                method: 'POST',
                mode: 'cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: item.type, ...item.data })
            });
            const result = await response.json();
            if (!result.success) {
                item.retry++;
                if (item.retry < 5) syncQueue.push(item);
            }
        } catch (error) {
            item.retry++;
            if (item.retry < 5) syncQueue.push(item);
        }
    }

    isSyncing = false;
    updateSyncStatus();
    
    // Setelah kirim data, langsung tarik data terbaru untuk sinkronisasi saldo
    if (navigator.onLine) syncFromServer(currentKasir, true);
}

// ========== GET DARI SERVER (PULL DATA) ==========
async function syncFromServer(kasirName, force = false) {
    if (!kasirName || !navigator.onLine) return false;
    
    const now = Date.now();
    // Jika tidak force, beri jeda minimal 5 detik antar request
    if (!force && (now - lastSyncTime) < 5000) return false;
    if (isSyncing) return false;

    isSyncing = true;
    updateSyncStatus();

    try {
        const response = await fetch(`${APP_URL}?action=getData&kasir=${kasirName}&_=${now}&device=${getDeviceId()}`);
        const result = await response.json();

        if (result.success && result.data) {
            let hasChanges = false;

            // 1. Gabungkan Transaksi (ID yang belum ada di lokal)
            if (result.data.transactions) {
                const localIds = new Set(currentData.tr.map(t => t.id));
                const newItems = result.data.transactions.filter(t => !localIds.has(t.id));
                
                if (newItems.length > 0) {
                    currentData.tr = [...newItems, ...currentData.tr];
                    // Urutkan berdasarkan waktu terbaru
                    currentData.tr.sort((a, b) => new Date(b.waktu || 0) - new Date(a.waktu || 0));
                    hasChanges = true;
                }
            }

            // 2. Gabungkan Riwayat Saldo
            if (result.data.saldoHistory) {
                const localSIds = new Set(currentData.ts.map(s => s.id));
                const newSItems = result.data.saldoHistory.filter(s => !localSIds.has(s.id));
                if (newSItems.length > 0) {
                    currentData.ts = [...newSItems, ...currentData.ts];
                    hasChanges = true;
                }
            }

            // 3. Update Saldo (Selalu ikuti server sebagai sumber kebenaran)
            if (result.data.kasirInfo) {
                const info = result.data.kasirInfo;
                if (currentData.bank !== info.bank || currentData.cash !== info.cash) {
                    currentData.bank = info.bank;
                    currentData.cash = info.cash;
                    currentData.tarik = info.tarik;
                    currentData.aks = info.aks;
                    currentData.admin = info.admin;
                    hasChanges = true;
                }
            }

            if (hasChanges) {
                localStorage.setItem('alfaza_db', JSON.stringify(db));
                updateUI();
                refreshHistory();
                if (document.getElementById('page-report').classList.contains('active')) showReport();
            }

            lastSyncTime = now;
            return true;
        }
        return false;
    } catch (error) {
        console.error('Sync error:', error);
        return false;
    } finally {
        isSyncing = false;
        updateSyncStatus();
    }
}

function startBackgroundSync() {
    if (bgSyncInterval) clearInterval(bgSyncInterval);
    // Jalankan setiap 15 detik untuk simulasi real-time
    bgSyncInterval = setInterval(() => {
        if (currentKasir && navigator.onLine && !document.hidden) {
            const isTyping = document.activeElement.tagName === 'INPUT';
            if (!isTyping) syncFromServer(currentKasir, true);
        }
    }, 15000); 
}

function stopBackgroundSync() {
    if (bgSyncInterval) clearInterval(bgSyncInterval);
    bgSyncInterval = null;
}

// Jalankan sync saat aplikasi dibuka kembali (setelah layar mati/pindah tab)
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && currentKasir) {
        syncFromServer(currentKasir, true);
    }
});

function updateSyncStatus() {
    const syncText = document.getElementById('sync-text');
    if (!syncText) return;
    if (!navigator.onLine) {
        syncText.innerHTML = '📡 OFFLINE';
        syncText.parentElement.style.background = '#fee2e2';
    } else if (syncQueue.length > 0 || isSyncing) {
        syncText.innerHTML = '🔄 SYNCING...';
        syncText.parentElement.style.background = '#fef3c7';
    } else {
        syncText.innerHTML = '☁️ SYNCED';
        syncText.parentElement.style.background = '#eef2ff';
    }
}

async function manualSync() {
    if (!navigator.onLine) return showToast('⚠️ Offline', true);
    showToast('🔄 Sinkronisasi...', false);
    await processSyncQueue();
    const success = await syncFromServer(currentKasir, true);
    if (success) showToast('✅ Data Terbaru');
}

function loadPendingSync() {
    const pending = localStorage.getItem('alfaza_pending_sync');
    if (pending) {
        try {
            syncQueue = JSON.parse(pending);
            localStorage.removeItem('alfaza_pending_sync');
            processSyncQueue();
        } catch (e) { }
    }
}

window.addEventListener('beforeunload', () => {
    if (syncQueue.length > 0) localStorage.setItem('alfaza_pending_sync', JSON.stringify(syncQueue));
});

// FUNGSI ABSENSI
function recordAttendance(kasirName) {
    let today = getToday();
    if (!db[kasirName].attendance) db[kasirName].attendance = {};
    if (!db[kasirName].attendance[today]) {
        db[kasirName].attendance[today] = getCurrentTime();
        localStorage.setItem('alfaza_db', JSON.stringify(db));
    }
    return db[kasirName].attendance[today];
}

function loadAttendanceHistory() {
    let list = [];
    KASIR_NAMES.forEach(k => {
        if (db[k].attendance) {
            Object.entries(db[k].attendance).forEach(([date, time]) => {
                list.push({ date, kasir: k, time });
            });
        }
    });
    list.sort((a, b) => b.date.localeCompare(a.date));
    let html = list.map(item => `<tr><td>${item.date}</td><td>${item.kasir}</td><td>${item.time}</td></tr>`).join('');
    document.getElementById('attendanceList').innerHTML = html || '<tr><td colspan="3" class="empty">Belum ada data</td></tr>';
}