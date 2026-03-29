// transactions.js - Logika Transaksi & Update Saldo

function selectCategory(cat, el) {
    activeCategory = cat;
    document.querySelectorAll('#categoryGrid .category-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    document.getElementById('inputNominal').focus();
}

async function saveTransaction() {
    if (userRole === 'owner' || !currentKasir) {
        alert("Gunakan Akun KASIR untuk bertransaksi");
        return;
    }

    let nom = toNumber(document.getElementById('inputNominal').value);
    let adm = toNumber(document.getElementById('inputAdmin').value);
    let ket = document.getElementById('inputNote').value;
    
    if (!nom) return alert("Masukkan nominal!");

    const now = new Date();
    const data = {
        id: generateUniqueId(),
        waktu: now.toISOString(),
        tgl: getToday(),
        jam: now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        kat: activeCategory,
        nom: nom,
        adm: adm,
        ket: ket,
        kasir: currentKasir
    };

    // 1. UPDATE SALDO LOKAL (INSTAN FEEDBACK)
    if (activeCategory === 'TARIK TUNAI') {
        currentData.cash -= nom;
        currentData.tarik += nom;
    } else if (activeCategory === 'AKSESORIS') {
        currentData.aks += nom;
    } else {
        currentData.bank -= nom;
        currentData.cash += nom;
    }
    currentData.admin += adm;
    currentData.tr.unshift(data);

    // 2. SIMPAN LOKAL & UPDATE UI
    localStorage.setItem('alfaza_db', JSON.stringify(db));
    updateUI();
    refreshHistory();

    // 3. RESET FORM
    document.getElementById('inputNominal').value = '';
    document.getElementById('inputAdmin').value = '';
    document.getElementById('inputNote').value = '';
    showToast('💾 Tersimpan lokal', false);

    // 4. KIRIM KE SERVER (ASYNC)
    queueSync('saveTransaction', data);
}

function openSaldoModal() {
    document.getElementById('modalSaldo').style.display = 'flex';
    document.getElementById('saldoAmount').focus();
}

function openSaldoRealModal() {
    document.getElementById('modalSaldoReal').style.display = 'flex';
    document.getElementById('realAmount').focus();
}

async function saveSaldo() {
    let jenis = document.getElementById('saldoType').value;
    let nom = toNumber(document.getElementById('saldoAmount').value);
    if (!nom) return;

    let data = {
        id: generateUniqueId(),
        waktu: new Date().toISOString(),
        tgl: getToday(),
        jam: getCurrentTime(),
        jenis: jenis,
        nom: nom,
        ket: 'Tambah Saldo',
        kasir: currentKasir
    };

    if (jenis === 'Bank') currentData.bank += nom;
    else currentData.cash += nom;

    currentData.ts.unshift(data);
    localStorage.setItem('alfaza_db', JSON.stringify(db));
    updateUI();
    closeModal('modalSaldo');
    
    queueSync('saveSaldoAdjust', data);
    refreshHistory();
}

async function saveSaldoReal() {
    let nom = toNumber(document.getElementById('realAmount').value);
    let ket = document.getElementById('realNote').value;
    if (!nom) return;

    let data = {
        id: generateUniqueId(),
        waktu: new Date().toISOString(),
        tgl: getToday(),
        jam: getCurrentTime(),
        jenis: 'Saldo Real App',
        nom: nom,
        ket: ket,
        kasir: currentKasir
    };

    currentData.ts.unshift(data);
    localStorage.setItem('alfaza_db', JSON.stringify(db));
    updateUI();
    closeModal('modalSaldoReal');
    
    queueSync('saveSaldoAdjust', data);
    refreshHistory();
}

function openEditModal(id) {
    if (userRole !== 'owner') return;
    let tr = currentData.tr.find(t => t.id === id);
    if (!tr) return;
    editId = id;
    document.getElementById('editAmount').value = formatNumber(tr.nom);
    document.getElementById('editAdminFee').value = formatNumber(tr.adm);
    document.getElementById('editNote').value = tr.ket || '';
    document.getElementById('modalEdit').style.display = 'flex';
}

function saveEdit() {
    let tr = currentData.tr.find(t => t.id === editId);
    if (!tr) return;

    let newNom = toNumber(document.getElementById('editAmount').value);
    let newAdm = toNumber(document.getElementById('editAdminFee').value);
    let newKet = document.getElementById('editNote').value;

    // Hitung ulang saldo di lokal (Undo lama, apply baru)
    if (tr.kat === 'TARIK TUNAI') { currentData.cash += tr.nom; currentData.tarik -= tr.nom; }
    else if (tr.kat === 'AKSESORIS') { currentData.aks -= tr.nom; }
    else { currentData.bank += tr.nom; currentData.cash -= tr.nom; }
    currentData.admin -= tr.adm;

    if (tr.kat === 'TARIK TUNAI') { currentData.cash -= newNom; currentData.tarik += newNom; }
    else if (tr.kat === 'AKSESORIS') { currentData.aks += newNom; }
    else { currentData.bank -= newNom; currentData.cash += newNom; }
    currentData.admin += newAdm;

    tr.nom = newNom;
    tr.adm = newAdm;
    tr.ket = newKet;

    localStorage.setItem('alfaza_db', JSON.stringify(db));
    updateUI();
    refreshHistory();
    closeModal('modalEdit');
    queueSync('updateTransaction', tr);
}

function deleteTransaction(id) {
    if (userRole !== 'owner' || !confirm('Hapus transaksi?')) return;
    let tr = currentData.tr.find(t => t.id === id);
    if (!tr) return;

    if (tr.kat === 'TARIK TUNAI') { currentData.cash += tr.nom; currentData.tarik -= tr.nom; }
    else if (tr.kat === 'AKSESORIS') { currentData.aks -= tr.nom; }
    else { currentData.bank += tr.nom; currentData.cash -= tr.nom; }
    currentData.admin -= tr.adm;

    currentData.tr = currentData.tr.filter(t => t.id !== id);
    localStorage.setItem('alfaza_db', JSON.stringify(db));
    updateUI();
    refreshHistory();
    queueSync('deleteTransaction', { id: tr.id, kat: tr.kat, nom: tr.nom, adm: tr.adm });
}

function setTransFilter(kat, el) {
    transFilter = kat;
    document.querySelectorAll('#transFilter .filter-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    refreshHistory();
}

function setSaldoFilter(kat, el) {
    saldoFilter = kat;
    document.querySelectorAll('#saldoFilter .filter-btn').forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    refreshHistory();
}