(() => {
  const STORAGE_KEY = "ruangnada-state-v1";
  const DB_NAME = "ruangnada-media-v1";
  const DB_STORE = "media";
  const audio = document.querySelector("#audio-player");
  const content = document.querySelector("#content");
  const modalRoot = document.querySelector("#modal-root");
  const toastNode = document.querySelector("#toast");
  const searchInput = document.querySelector("#search-input");
  const objectUrls = new Map();
  let toastTimer;
  let currentView = "home";
  let queue = [];
  let queueIndex = -1;
  let shuffled = false;
  let repeat = false;
  let dbPromise;

  const seeds = [
    { id: "seed-1", title: "Golden Hour", artist: "JVKE", album: "this is what ____ feels like", duration: "3:29", cover: "linear-gradient(145deg,#e7b46b,#a66647)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3" },
    { id: "seed-2", title: "Sunset Lover", artist: "Petit Biscuit", album: "Presence", duration: "3:57", cover: "linear-gradient(145deg,#b8a6d0,#656d9d)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3" },
    { id: "seed-3", title: "Coffee Breath", artist: "Sofia Mills", album: "Coffee Breath", duration: "2:44", cover: "linear-gradient(145deg,#d9a25c,#a55040)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3" },
    { id: "seed-4", title: "Bloom", artist: "The Paper Kites", album: "Woodland", duration: "3:30", cover: "linear-gradient(145deg,#8cae96,#476c62)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3" },
    { id: "seed-5", title: "Space Song", artist: "Beach House", album: "Depression Cherry", duration: "5:20", cover: "linear-gradient(145deg,#8382aa,#42445e)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-5.mp3" },
    { id: "seed-6", title: "Best Part", artist: "Daniel Caesar", album: "Freudian", duration: "3:29", cover: "linear-gradient(145deg,#a99878,#514941)", source: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-6.mp3" }
  ];

  let state = loadState();

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && Array.isArray(saved.tracks)) {
        return {
          users: Array.isArray(saved.users) ? saved.users : [],
          tracks: saved.tracks,
          trash: Array.isArray(saved.trash) ? saved.trash : [],
          follows: saved.follows && typeof saved.follows === "object" ? saved.follows : {},
          likes: saved.likes && typeof saved.likes === "object" ? saved.likes : {},
          currentUser: saved.currentUser || null,
          wallpaper: saved.wallpaper || "default"
        };
      }
    } catch (error) {
      console.error("Tidak dapat membaca data RuangNada.", error);
    }
    return { users: [], tracks: seeds.map(track => ({ ...track, visibility: "public", owner: null, likes: 0 })), trash: [], follows: {}, likes: {}, currentUser: null, wallpaper: "default" };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error("Tidak dapat menyimpan data RuangNada.", error);
      showToast("Penyimpanan browser penuh. Hapus beberapa lagu atau data.");
    }
  }

  function openDatabase() {
    if (!("indexedDB" in window)) return Promise.reject(new Error("Penyimpanan file tidak tersedia di browser ini."));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE, { keyPath: "id" });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Gagal membuka penyimpanan media."));
      });
    }
    return dbPromise;
  }

  async function storeMedia(id, blob) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put({ id, blob });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menyimpan file."));
    });
  }

  async function getMedia(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const request = tx.objectStore(DB_STORE).get(id);
      request.onsuccess = () => resolve(request.result?.blob || null);
      request.onerror = () => reject(request.error || new Error("Gagal membaca file."));
    });
  }

  async function removeMedia(id) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Gagal menghapus file."));
    });
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function currentAccount() {
    return state.users.find(user => user.username === state.currentUser) || null;
  }

  function displayName(user) {
    return user?.admin ? "RuangNada" : user?.username || "";
  }

  function isAdmin() {
    return currentAccount()?.admin === true;
  }

  function getTrackSource(track) {
    if (track.mediaId && objectUrls.has(track.mediaId)) return objectUrls.get(track.mediaId);
    return track.source || "";
  }

  function getCover(track) {
    if (track.coverMediaId && objectUrls.has(track.coverMediaId)) return objectUrls.get(track.coverMediaId);
    return "";
  }

  function isLiked(track) {
    const account = currentAccount();
    return !!account && (state.likes[account.username] || []).includes(track.id);
  }

  function visibleTracks({ includePrivate = false } = {}) {
    const user = currentAccount();
    return state.tracks.filter(track => {
      if (track.owner === "__admin__" || track.owner === null) return true;
      if (track.visibility === "public") return true;
      if (includePrivate && isAdmin()) return true;
      return user && track.owner === user.username;
    });
  }

  function searchableTracks(tracks) {
    const query = searchInput.value.trim().toLowerCase();
    return query ? tracks.filter(track => `${track.title} ${track.artist} ${track.album || ""}`.toLowerCase().includes(query)) : tracks;
  }

  function trackCover(track, extraClass = "") {
    const image = getCover(track);
    return `<span class="track-cover ${extraClass}" style="--cover:${escapeHtml(track.cover || "linear-gradient(145deg,#778b66,#465641)")}">${image ? `<img class="cover-image" src="${image}" alt="">` : "♫"}</span>`;
  }

  function trackRows(tracks, { admin = false, trash = false } = {}) {
    if (!tracks.length) return "";
    return `<table class="track-table"><thead><tr><th>#</th><th>Judul</th><th>Album</th><th>${admin ? "Visibilitas" : "Durasi"}</th><th></th></tr></thead><tbody>${tracks.map((track, index) => {
      const ownerName = track.owner ? displayName(state.users.find(user => user.username === track.owner)) || track.artist : track.artist;
      let actions = "";
      if (trash) {
        actions = `<button class="mini-action" title="Pulihkan" data-action="restore-track" data-id="${escapeHtml(track.id)}">↶</button><button class="mini-action" title="Hapus permanen" data-action="delete-permanently" data-id="${escapeHtml(track.id)}">×</button>`;
      } else {
        actions = `<button class="mini-action ${isLiked(track) ? "liked" : ""}" title="${isLiked(track) ? "Hapus dari favorit" : "Simpan ke favorit"}" data-action="like-track" data-id="${escapeHtml(track.id)}">${isLiked(track) ? "♥" : "♡"}</button><button class="mini-action" title="Bagikan" data-action="share-track" data-id="${escapeHtml(track.id)}">↗</button>${currentAccount() ? `<button class="mini-action" title="Unduh" data-action="download-track" data-id="${escapeHtml(track.id)}">⇩</button>` : ""}`;
        if (admin) {
          actions = `<button class="mini-action" title="${track.visibility === "private" ? "Jadikan publik" : "Jadikan privat"}" data-action="toggle-visibility" data-id="${escapeHtml(track.id)}">${track.visibility === "private" ? "◉" : "◌"}</button><button class="mini-action" title="Hapus lagu" data-action="trash-track" data-id="${escapeHtml(track.id)}">×</button>`;
        } else if (currentAccount() && (track.owner === currentAccount().username || isAdmin())) {
          actions += `<button class="mini-action" title="Pindahkan ke sampah" data-action="trash-track" data-id="${escapeHtml(track.id)}">▱</button>`;
        }
      }
      return `<tr class="track-row ${queue[queueIndex] === track.id ? "is-playing" : ""}" data-action="play-track" data-id="${escapeHtml(track.id)}"><td><span class="track-number">${String(index + 1).padStart(2, "0")}</span></td><td><div class="track-primary">${trackCover(track)}<span class="track-meta"><strong>${escapeHtml(track.title)} ${track.owner && state.users.find(user => user.username === track.owner)?.admin ? '<i class="verified">✓</i>' : ""}</strong><span>${escapeHtml(ownerName)}</span></span></div></td><td>${escapeHtml(track.album || "Single")}</td><td>${admin ? `<span class="visibility-pill ${track.visibility === "private" ? "private" : ""}">${track.visibility === "private" ? "Privat" : "Publik"}</span>` : escapeHtml(track.duration || "—")}</td><td><div class="row-actions">${actions}</div></td></tr>`;
    }).join("")}</tbody></table>`;
  }

  function emptyState(icon, title, description, button = "") {
    return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${title}</strong><p>${description}</p>${button}</div>`;
  }

  function setView(view) {
    currentView = view;
    const labels = { home: "Beranda", explore: "Jelajahi", library: "Koleksi saya", community: "Komunitas", trash: "Sampah", settings: "Pengaturan", admin: "Admin" };
    document.querySelector("#crumb-title").textContent = labels[view] || "Beranda";
    document.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
    render();
  }

  function pageHeading(title, description, button = "") {
    return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>${button}</div>`;
  }

  function renderHome() {
    const tracks = searchableTracks(visibleTracks().filter(track => track.visibility === "public"));
    const mixTracks = tracks.slice(0, 4);
    return `<section class="hero"><div class="hero-copy"><div class="eyebrow">RUANG DENGAR PRIBADIMU</div><h1>Temukan nada yang terasa seperti kamu.</h1><p>Putar tanpa jeda, temukan cerita baru, dan bagikan lagu yang kamu suka.</p><div class="hero-actions"><button class="button button-lime" data-action="play-all">▶ &nbsp; Putar semua lagu</button><button class="button button-ghost" data-view="explore">Jelajahi musik &nbsp; ↗</button></div></div><div class="hero-art"><div class="vinyl"></div><div class="vinyl-arm"></div></div></section>
      <div class="section-heading"><div><h2>Campuran untukmu</h2><p>Kurasi kecil untuk menemani harimu</p></div><button class="text-button" data-view="explore">Lihat semua &nbsp; →</button></div>
      <div class="mix-grid">${mixTracks.slice(0, 4).map((track, index) => `<article class="mix-card" data-action="play-track" data-id="${escapeHtml(track.id)}"><div class="mix-art" style="background:${escapeHtml(track.cover || "")}"><span>${["sun.", "haze", "slow", "green"][index] || "play"}</span></div><h3>${escapeHtml(track.title)}</h3><p>${escapeHtml(track.artist)}</p></article>`).join("") || emptyState("♫", "Belum ada lagu", "Tambahkan lagu pertamamu untuk mulai mendengarkan.", '<button class="button button-lime button-small" data-action="post-track">＋ Unggah lagu</button>')}</div>
      <div class="section-heading"><div><h2>Lagu yang lagi berputar</h2><p>Semua lagu publik, satu alur putar</p></div><button class="text-button" data-action="play-all">▶ Putar semua</button></div>
      ${tracks.length ? trackRows(tracks.slice(0, 8)) : emptyState("⌕", "Belum ada hasil", "Coba kata pencarian lain atau tambahkan lagu baru.")}`;
  }

  function renderExplore() {
    const tracks = searchableTracks(visibleTracks().filter(track => track.visibility === "public"));
    return `${pageHeading("Jelajahi", "Musik publik dari RuangNada.", `<button class="button button-lime" data-action="post-track">＋ Unggah lagu</button>`)}
      <div class="section-heading" style="margin-top:0"><div><h2>Semua lagu</h2><p>${tracks.length} lagu tersedia</p></div><button class="text-button" data-action="play-all">▶ Putar semua</button></div>
      ${tracks.length ? trackRows(tracks) : emptyState("⌕", "Belum ada lagu", "Jadilah yang pertama membagikan musik.")}`;
  }

  function renderLibrary() {
    if (!currentAccount()) return `${pageHeading("Koleksi saya", "Masuk untuk menyimpan lagu dan mengelola unggahanmu.")}${emptyState("♡", "Koleksimu dimulai di sini", "Buat akun untuk menyimpan lagu favorit dan mengunggah musik.", '<button class="button button-lime button-small" data-action="auth">Masuk / Daftar</button>')}`;
    const likedIds = state.likes[currentAccount().username] || [];
    const liked = searchableTracks(visibleTracks({ includePrivate: true }).filter(track => likedIds.includes(track.id)));
    const mine = searchableTracks(state.tracks.filter(track => track.owner === currentAccount().username));
    return `${pageHeading("Koleksi saya", `Hai ${escapeHtml(currentAccount().username)}, semua yang kamu simpan dan unggah ada di sini.`, `<button class="button button-lime" data-action="post-track">＋ Unggah lagu</button>`)}
      <div class="section-heading" style="margin-top:0"><div><h2>Lagu favorit</h2><p>${liked.length} lagu tersimpan</p></div></div>${liked.length ? trackRows(liked) : emptyState("♡", "Belum ada favorit", "Tekan ikon hati pada lagu untuk menyimpannya.")}
      <div class="section-heading"><div><h2>Unggahan saya</h2><p>${mine.length} lagu</p></div></div>${mine.length ? trackRows(mine) : emptyState("♫", "Belum ada unggahan", "Unggah lagu dan bagikan dengan komunitas.")}`;
  }

  function renderCommunity() {
    const users = state.users.filter(user => user.username !== state.currentUser);
    const following = currentAccount() ? state.follows[currentAccount().username] || [] : [];
    const cards = users.map(user => `<article class="creator-card"><div class="creator-top"><span class="avatar ${user.admin ? "admin-avatar" : ""}">${escapeHtml(user.admin ? "RN" : user.username.slice(0, 2).toUpperCase())}</span><div class="creator-name"><strong>${escapeHtml(displayName(user))} ${user.admin ? '<i class="verified">✓</i>' : ""}</strong><span>${state.tracks.filter(track => track.owner === user.username && track.visibility === "public").length} lagu publik</span></div>${currentAccount() ? `<button class="follow-button ${following.includes(user.username) ? "following" : ""}" data-action="toggle-follow" data-user="${escapeHtml(user.username)}">${following.includes(user.username) ? "Mengikuti" : "＋ Ikuti"}</button>` : ""}</div><p>${user.admin ? "Pengelola RuangNada. Musik menyatukan kita." : "Berbagi lagu dan cerita di RuangNada."}</p></article>`).join("");
    return `${pageHeading("Komunitas", "Ikuti kreator, temukan musik baru, dan bagikan lagu versimu.", `<button class="button button-lime" data-action="post-track">＋ Bagikan lagu</button>`)}
      <div class="section-heading" style="margin-top:0"><div><h2>Kreator di RuangNada</h2><p>${users.length} akun</p></div></div>
      ${users.length ? `<div class="community-grid">${cards}</div>` : emptyState("♧", "Komunitasmu menunggu", "Daftarkan akun lain untuk mulai mengikuti kreator.", currentAccount() ? "" : '<button class="button button-lime button-small" data-action="auth">Daftar akun</button>')}
      <div class="section-heading"><div><h2>Lagu dari yang kamu ikuti</h2><p>Lagu publik terbaru</p></div></div>
      ${following.length ? trackRows(searchableTracks(state.tracks.filter(track => following.includes(track.owner) && track.visibility === "public"))) : emptyState("♫", "Belum mengikuti siapa pun", "Ikuti akun untuk menemukan lagu yang mereka bagikan.")}`;
  }

  function renderTrash() {
    const deleted = state.trash.filter(entry => isAdmin() || entry.deletedBy === state.currentUser);
    return `${pageHeading("Sampah", "Lagu yang dihapus bisa dipulihkan atau dihapus permanen.")}
      ${deleted.length ? trackRows(deleted.map(entry => entry.track), { trash: true }) : emptyState("▱", "Sampahmu kosong", "Lagu yang kamu hapus akan muncul di sini.")}`;
  }

  function renderSettings() {
    const options = [["default", "Hijau senja", "wallpaper-default"], ["dusk", "Mendung hangat", "wallpaper-dusk"], ["ocean", "Biru tenang", "wallpaper-ocean"], ["night", "Malam ungu", "wallpaper-night"]];
    return `${pageHeading("Pengaturan", "Atur tampilan dan pengalaman mendengarkanmu.")}
      <section class="setting-card"><h3>Wallpaper</h3><p>Pilih suasana untuk latar belakang RuangNada.</p><div class="wallpaper-grid">${options.map(([id, title, className]) => `<button class="wallpaper-choice ${state.wallpaper === id ? "selected" : ""} ${className}" data-action="wallpaper" data-wallpaper="${id}" aria-label="Gunakan wallpaper ${title}"><span>${title}</span></button>`).join("")}<button class="custom-wallpaper" data-action="choose-wallpaper">＋ Pilih dari galeri</button><input id="wallpaper-file" type="file" accept="image/*" hidden></div></section>
      <section class="setting-card"><h3>Akun</h3><p>Akun demo ini tersimpan hanya di browser dan perangkat ini.</p><div class="setting-row"><div><strong>${currentAccount() ? escapeHtml(currentAccount().username) : "Belum masuk"}</strong><span>${currentAccount() ? "Kelola koleksi dan unggahanmu" : "Masuk untuk menyimpan atau mengunduh musik"}</span></div>${currentAccount() ? '<button class="button button-ghost button-small" data-action="logout">Keluar</button>' : '<button class="button button-lime button-small" data-action="auth">Masuk / Daftar</button>'}</div></section>
      <p class="form-note">Prototype lokal: akun dan data tersimpan di browser ini, bukan di server. Gunakan kata sandi khusus untuk demo, bukan kata sandi akun lain.</p>`;
  }

  function renderAdmin() {
    if (!isAdmin()) return `${pageHeading("Admin", "Akses khusus untuk mengelola lagu publik.", `<button class="button button-lime" data-action="admin-login">Masuk admin</button>`)}${emptyState("♢", "Area admin", "Masuk dengan kunci admin untuk mengelola visibilitas dan lagu publik.")}`;
    const tracks = searchableTracks(state.tracks);
    return `${pageHeading("Kontrol publik", "Kelola visibilitas semua lagu di RuangNada.", `<button class="button button-lime" data-action="post-track" data-admin-upload="true">＋ Tambah lagu publik</button>`)}
      <div class="section-heading" style="margin-top:0"><div><h2>Semua lagu</h2><p>${tracks.length} lagu · gunakan ◉ untuk ganti publik / privat</p></div></div>${tracks.length ? trackRows(tracks, { admin: true }) : emptyState("♫", "Belum ada lagu", "Tambahkan lagu publik pertamamu.")}`;
  }

  function render() {
    document.querySelector("#trash-count").textContent = String(state.trash.filter(entry => isAdmin() || entry.deletedBy === state.currentUser).length);
    document.querySelector("#admin-banner").classList.toggle("hidden", !isAdmin());
    document.querySelector("#account-area").innerHTML = currentAccount()
      ? `<button class="account-button" data-action="profile-menu"><span class="avatar ${isAdmin() ? "admin-avatar" : ""}">${escapeHtml(isAdmin() ? "RN" : currentAccount().username.slice(0, 2).toUpperCase())}</span><span class="account-info"><strong>${escapeHtml(displayName(currentAccount()))} ${isAdmin() ? '<i class="verified">✓</i>' : ""}</strong><span>${isAdmin() ? "Admin RuangNada" : "Pendengar"}</span></span></button>`
      : `<button class="button button-ghost button-small" data-action="auth">Masuk</button>`;
    const views = { home: renderHome, explore: renderExplore, library: renderLibrary, community: renderCommunity, trash: renderTrash, settings: renderSettings, admin: renderAdmin };
    content.innerHTML = (views[currentView] || renderHome)();
    applyWallpaper();
    updatePlayerButtons();
  }

  function applyWallpaper() {
    document.body.classList.remove("wallpaper-dusk", "wallpaper-ocean", "wallpaper-night", "wallpaper-custom");
    if (["dusk", "ocean", "night"].includes(state.wallpaper)) document.body.classList.add(`wallpaper-${state.wallpaper}`);
    if (state.wallpaper === "custom" && objectUrls.has("wallpaper")) {
      document.body.classList.add("wallpaper-custom");
      document.body.style.backgroundImage = `linear-gradient(rgba(12,14,12,.84),rgba(12,14,12,.84)),url("${objectUrls.get("wallpaper")}")`;
    } else {
      document.body.style.backgroundImage = "";
    }
  }

  function showToast(message) {
    toastNode.textContent = message;
    toastNode.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove("visible"), 2600);
  }

  function openModal(title, description, body, className = "") {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop-close"><section class="modal ${className}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}"><div class="modal-head"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div><button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button></div>${body}</section></div>`;
    modalRoot.querySelector("input:not([type=hidden])")?.focus();
  }

  function closeModal() {
    modalRoot.innerHTML = "";
  }

  function openAuth(mode = "login") {
    const signup = mode === "signup";
    openModal(signup ? "Buat akun" : "Selamat datang kembali", signup ? "Cukup username dan kata sandi untuk mulai." : "Masuk untuk menyimpan koleksi dan mengunduh lagu.", `<form id="auth-form" data-mode="${signup ? "signup" : "login"}">
      <div class="form-field"><label for="auth-username">Username</label><input id="auth-username" name="username" autocomplete="username" minlength="3" maxlength="20" placeholder="contoh: nadia" required></div>
      <div class="form-field"><label for="auth-password">Kata sandi</label><input id="auth-password" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="4" placeholder="Minimal 4 karakter" required></div>
      <button class="button button-lime modal-submit" type="submit">${signup ? "Daftar sekarang" : "Masuk"}</button><p class="form-note">Data akun demo hanya tersimpan di browser ini. Jangan gunakan kata sandi yang dipakai di layanan lain.</p>
      <p class="form-switch">${signup ? "Sudah punya akun?" : "Belum punya akun?"} <button type="button" data-action="switch-auth" data-mode="${signup ? "login" : "signup"}">${signup ? "Masuk" : "Daftar"}</button></p></form>`);
  }

  function openPostForm(adminUpload = false) {
    if (!currentAccount()) {
      openAuth("signup");
      showToast("Daftar atau masuk sebelum mengunggah lagu.");
      return;
    }
    openModal("Unggah lagu", "Bagikan file audio dari perangkatmu.", `<form id="upload-form">
      <label class="upload-drop" for="audio-file"><span style="font-size:20px">♫</span><strong id="file-name">Pilih file audio</strong><span>MP3, WAV, OGG, atau M4A</span><input id="audio-file" name="audioFile" type="file" accept="audio/*" required></label>
      <div class="form-field" style="margin-top:14px"><label for="song-title">Judul lagu</label><input id="song-title" name="title" maxlength="80" placeholder="Judul lagu" required></div>
      <div class="form-field"><label for="song-artist">Nama artis</label><input id="song-artist" name="artist" maxlength="50" placeholder="${escapeHtml(displayName(currentAccount()))}" value="${escapeHtml(displayName(currentAccount()))}" required></div>
      <div class="form-field"><label for="song-album">Album (opsional)</label><input id="song-album" name="album" maxlength="80" placeholder="Single"></div>
      ${isAdmin() ? `<div class="form-field"><label for="song-visibility">Visibilitas</label><select name="visibility" id="song-visibility"><option value="${adminUpload ? "public" : "public"}">Publik</option><option value="private">Privat</option></select></div>` : ""}
      <button class="button button-lime modal-submit" type="submit">＋ Unggah lagu</button><p class="form-note">File audio tersimpan di browser ini dan dapat diputar dari perangkat ini.</p></form>`, "modal-wide");
    document.querySelector("#audio-file").addEventListener("change", event => {
      const file = event.target.files[0];
      if (file) {
        document.querySelector("#file-name").textContent = file.name;
        const title = document.querySelector("#song-title");
        if (!title.value) title.value = file.name.replace(/\.[^.]+$/, "");
      }
    });
  }

  function openAdminLogin() {
    if (isAdmin()) {
      setView("admin");
      return;
    }
    const admin = state.users.find(user => user.username === "__admin__") || { username: "__admin__", password: "", admin: true };
    if (!state.users.includes(admin)) state.users.push(admin);
    state.currentUser = admin.username;
    saveState();
    setView("admin");
    showToast("Admin demo aktif. Perubahan hanya tersimpan di browser ini.");
  }

  function openQueue() {
    const tracks = queue.map(id => state.tracks.find(track => track.id === id)).filter(Boolean);
    openModal("Daftar putar", `${tracks.length} lagu dalam antrean.`, tracks.length ? tracks.map(track => `<div class="queue-item" data-action="play-track" data-id="${escapeHtml(track.id)}">${trackCover(track)}<span class="track-meta"><strong>${escapeHtml(track.title)}</strong><span>${escapeHtml(track.artist)}</span></span></div>`).join("") : '<div class="queue-empty">Putar semua lagu untuk membuat antrean.</div>');
  }

  function activeQueue() {
    return visibleTracks().filter(track => track.visibility === "public").map(track => track.id);
  }

  async function playTrack(id, requestedQueue = null) {
    const track = state.tracks.find(item => item.id === id);
    if (!track) return;
    if (track.visibility === "private" && track.owner !== state.currentUser && !isAdmin()) return showToast("Lagu ini privat.");
    if (requestedQueue) queue = requestedQueue;
    else if (!queue.includes(id)) queue = activeQueue();
    queueIndex = queue.indexOf(id);
    if (queueIndex < 0) {
      queue = [id];
      queueIndex = 0;
    }
    const source = getTrackSource(track);
    if (!source) return showToast("File lagu tidak tersedia di perangkat ini.");
    if (audio.src !== new URL(source, window.location.href).href) audio.src = source;
    document.querySelector("#player-title").textContent = track.title;
    document.querySelector("#player-artist").textContent = track.artist;
    const cover = getCover(track);
    document.querySelector("#player-cover").innerHTML = cover ? `<img class="cover-image" src="${cover}" alt="">` : "♫";
    document.querySelector("#player-cover").style.background = track.cover || "";
    render();
    try {
      await audio.play();
    } catch (error) {
      console.error("Pemutaran gagal.", error);
      showToast("Lagu tidak dapat diputar. Periksa file atau koneksi.");
    }
    updatePlayerButtons();
  }

  function nextTrack(direction = 1) {
    if (!queue.length) queue = activeQueue();
    if (!queue.length) return showToast("Belum ada lagu untuk diputar.");
    if (repeat && direction === 1 && queueIndex >= 0) return playTrack(queue[queueIndex]);
    if (shuffled && queue.length > 1) {
      let next = queueIndex;
      while (next === queueIndex) next = Math.floor(Math.random() * queue.length);
      queueIndex = next;
    } else {
      queueIndex = (queueIndex + direction + queue.length) % queue.length;
    }
    playTrack(queue[queueIndex], queue);
  }

  function updatePlayerButtons() {
    document.querySelector(".play-button").textContent = audio.paused ? "▶" : "Ⅱ";
    document.querySelector(".play-button").setAttribute("aria-label", audio.paused ? "Putar" : "Jeda");
    document.querySelector('[data-action="shuffle"]').classList.toggle("active", shuffled);
    document.querySelector('[data-action="repeat"]').classList.toggle("active", repeat);
    const active = state.tracks.find(track => track.id === queue[queueIndex]);
    document.querySelector(".player-utility").classList.toggle("liked", !!active && isLiked(active));
  }

  function timeLabel(seconds) {
    if (!Number.isFinite(seconds)) return "0:00";
    const mins = Math.floor(seconds / 60);
    return `${mins}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  }

  async function toggleLike(id) {
    if (!currentAccount()) {
      openAuth("signup");
      return showToast("Masuk untuk menyimpan lagu favorit.");
    }
    const list = state.likes[currentAccount().username] || [];
    state.likes[currentAccount().username] = list.includes(id) ? list.filter(item => item !== id) : [...list, id];
    saveState();
    render();
  }

  async function shareTrack(id) {
    const track = state.tracks.find(item => item.id === id);
    if (!track) return;
    const shareData = { title: `${track.title} — RuangNada`, text: `Dengarkan ${track.title} oleh ${track.artist} di RuangNada.`, url: `${location.origin}${location.pathname}#lagu-${encodeURIComponent(track.id)}` };
    try {
      if (navigator.share) await navigator.share(shareData);
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        showToast("Tautan lagu disalin.");
      } else {
        showToast("Fitur berbagi tidak tersedia di browser ini.");
      }
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Berbagi gagal.", error);
        showToast("Lagu tidak dapat dibagikan saat ini.");
      }
    }
  }

  async function downloadTrack(id) {
    if (!currentAccount()) {
      openAuth("signup");
      return showToast("Masuk untuk mengunduh lagu.");
    }
    const track = state.tracks.find(item => item.id === id);
    if (!track) return;
    const source = getTrackSource(track);
    if (!source) return showToast("File lagu tidak tersedia.");
    const anchor = document.createElement("a");
    anchor.href = source;
    anchor.download = (track.fileName || `${track.artist} - ${track.title}.mp3`).replace(/[\\/:*?"<>|]/g, "_");
    anchor.rel = "noopener";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    showToast("Unduhan dimulai.");
  }

  function moveToTrash(id) {
    const index = state.tracks.findIndex(track => track.id === id);
    if (index < 0) return;
    const track = state.tracks[index];
    if (!isAdmin() && track.owner !== currentAccount()?.username) return showToast("Kamu hanya dapat menghapus lagu milikmu.");
    state.tracks.splice(index, 1);
    state.trash.unshift({ track, deletedBy: state.currentUser, deletedAt: Date.now() });
    saveState();
    render();
    showToast("Lagu dipindahkan ke sampah.");
  }

  function restoreTrack(id) {
    const index = state.trash.findIndex(entry => entry.track.id === id && (isAdmin() || entry.deletedBy === state.currentUser));
    if (index < 0) return;
    state.tracks.push(state.trash.splice(index, 1)[0].track);
    saveState();
    render();
    showToast("Lagu dipulihkan.");
  }

  async function deletePermanently(id) {
    const index = state.trash.findIndex(entry => entry.track.id === id && (isAdmin() || entry.deletedBy === state.currentUser));
    if (index < 0) return;
    const [entry] = state.trash.splice(index, 1);
    const track = entry.track;
    if (track.mediaId) await removeMedia(track.mediaId);
    if (track.coverMediaId) await removeMedia(track.coverMediaId);
    for (const [username, ids] of Object.entries(state.likes)) state.likes[username] = ids.filter(trackId => trackId !== id);
    saveState();
    render();
    showToast("Lagu dihapus permanen.");
  }

  function toggleFollow(username) {
    if (!currentAccount()) {
      openAuth("signup");
      return showToast("Masuk untuk mengikuti akun.");
    }
    const list = state.follows[currentAccount().username] || [];
    state.follows[currentAccount().username] = list.includes(username) ? list.filter(item => item !== username) : [...list, username];
    saveState();
    render();
  }

  function toggleVisibility(id) {
    if (!isAdmin()) return;
    const track = state.tracks.find(item => item.id === id);
    if (!track) return;
    track.visibility = track.visibility === "private" ? "public" : "private";
    saveState();
    render();
    showToast(`Lagu sekarang ${track.visibility === "private" ? "privat" : "publik"}.`);
  }

  function setWallpaper(wallpaper) {
    state.wallpaper = wallpaper;
    saveState();
    render();
  }

  function handleClick(event) {
    const target = event.target.closest("[data-action], [data-view]");
    if (!target) return;
    if (target.dataset.view) {
      setView(target.dataset.view);
      return;
    }
    const { action, id } = target.dataset;
    if (action === "backdrop-close" && event.target === target) closeModal();
    else if (action === "close-modal") closeModal();
    else if (action === "auth") openAuth("login");
    else if (action === "switch-auth") openAuth(target.dataset.mode);
    else if (action === "post-track") openPostForm(target.dataset.adminUpload === "true");
    else if (action === "admin-login") openAdminLogin();
    else if (action === "play-track") playTrack(id);
    else if (action === "play-all") {
      queue = activeQueue();
      if (queue.length) playTrack(queue[0], queue);
      else showToast("Belum ada lagu publik.");
    } else if (action === "like-track") {
      event.stopPropagation();
      toggleLike(id);
    } else if (action === "share-track") {
      event.stopPropagation();
      shareTrack(id);
    } else if (action === "download-track") {
      event.stopPropagation();
      downloadTrack(id);
    } else if (action === "trash-track") {
      event.stopPropagation();
      moveToTrash(id);
    } else if (action === "restore-track") {
      event.stopPropagation();
      restoreTrack(id);
    } else if (action === "delete-permanently") {
      event.stopPropagation();
      deletePermanently(id).catch(error => {
        console.error("Penghapusan permanen gagal.", error);
        showToast("File lagu gagal dihapus.");
      });
    } else if (action === "toggle-follow") {
      event.stopPropagation();
      toggleFollow(target.dataset.user);
    } else if (action === "toggle-visibility") {
      event.stopPropagation();
      toggleVisibility(id);
    } else if (action === "wallpaper") setWallpaper(target.dataset.wallpaper);
    else if (action === "choose-wallpaper") document.querySelector("#wallpaper-file").click();
    else if (action === "toggle-play") {
      if (audio.paused && !audio.src) {
        queue = activeQueue();
        if (queue.length) playTrack(queue[0], queue);
      } else if (audio.paused) audio.play().catch(error => {
        console.error("Pemutaran gagal.", error);
        showToast("Lagu tidak dapat diputar.");
      });
      else audio.pause();
    } else if (action === "previous") nextTrack(-1);
    else if (action === "next") nextTrack(1);
    else if (action === "shuffle") {
      shuffled = !shuffled;
      updatePlayerButtons();
    } else if (action === "repeat") {
      repeat = !repeat;
      updatePlayerButtons();
    } else if (action === "like-current") {
      const track = state.tracks.find(item => item.id === queue[queueIndex]);
      if (track) toggleLike(track.id);
      else showToast("Pilih lagu terlebih dahulu.");
    } else if (action === "show-queue") openQueue();
    else if (action === "profile-menu") {
      document.querySelector(".profile-menu")?.remove();
      const menu = document.createElement("div");
      menu.className = "profile-menu";
      menu.innerHTML = `<button data-action="view-library">Koleksi saya</button>${isAdmin() ? '<button data-action="open-admin">Kontrol admin</button>' : ""}<button data-action="logout">Keluar</button>`;
      document.querySelector(".topbar").append(menu);
    } else if (action === "view-library") setView("library");
    else if (action === "open-admin") setView("admin");
    else if (action === "logout") {
      state.currentUser = null;
      saveState();
      document.querySelector(".profile-menu")?.remove();
      setView("home");
      showToast("Kamu sudah keluar.");
    } else if (action === "focus-search") searchInput.focus();
  }

  async function handleSubmit(event) {
    const form = event.target;
    if (form.id === "auth-form") {
      event.preventDefault();
      const username = form.elements.username.value.trim().toLowerCase();
      const password = form.elements.password.value;
      const mode = form.dataset.mode;
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return showToast("Username: 3–20 karakter, gunakan huruf, angka, atau _.");
      if (username === "__admin__") return showToast("Username ini khusus untuk admin demo.");
      if (password.length < 4) return showToast("Kata sandi minimal 4 karakter.");
      const existing = state.users.find(user => user.username === username);
      if (mode === "signup") {
        if (existing) return showToast("Username sudah digunakan.");
        state.users.push({ username, password, admin: false });
      } else if (!existing || existing.password !== password) {
        return showToast("Username atau kata sandi salah.");
      }
      state.currentUser = username;
      saveState();
      closeModal();
      render();
      showToast(mode === "signup" ? "Akun berhasil dibuat. Selamat datang!" : "Berhasil masuk.");
    } else if (form.id === "upload-form") {
      event.preventDefault();
      const file = form.elements.audioFile.files[0];
      if (!file) return showToast("Pilih file audio terlebih dahulu.");
      if (!file.type.startsWith("audio/")) return showToast("Pilih file audio yang valid.");
      const id = `track-${crypto.randomUUID()}`;
      const track = {
        id,
        title: form.elements.title.value.trim(),
        artist: form.elements.artist.value.trim(),
        album: form.elements.album.value.trim() || "Single",
        duration: "",
        fileName: file.name,
        cover: "linear-gradient(145deg,#82986c,#414e3c)",
        mediaId: id,
        visibility: isAdmin() ? form.elements.visibility.value : "public",
        owner: currentAccount().username,
        likes: 0
      };
      try {
        await storeMedia(id, file);
        objectUrls.set(id, URL.createObjectURL(file));
        state.tracks.unshift(track);
        saveState();
        closeModal();
        setView(isAdmin() ? "admin" : "library");
        showToast("Lagu berhasil diunggah.");
      } catch (error) {
        console.error("Unggah lagu gagal.", error);
        showToast("Lagu gagal disimpan. Periksa ruang penyimpanan browser.");
      }
    }
  }

  async function handleWallpaperFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return showToast("Pilih file gambar.");
    try {
      await storeMedia("wallpaper", file);
      if (objectUrls.has("wallpaper")) URL.revokeObjectURL(objectUrls.get("wallpaper"));
      objectUrls.set("wallpaper", URL.createObjectURL(file));
      setWallpaper("custom");
      showToast("Wallpaper berhasil diperbarui.");
    } catch (error) {
      console.error("Wallpaper gagal disimpan.", error);
      showToast("Gambar gagal disimpan. Periksa ruang penyimpanan browser.");
    }
  }

  async function restoreWallpaper() {
    if (state.wallpaper !== "custom") return;
    try {
      const blob = await getMedia("wallpaper");
      if (blob) objectUrls.set("wallpaper", URL.createObjectURL(blob));
      else {
        state.wallpaper = "default";
        saveState();
      }
    } catch (error) {
      console.error("Wallpaper tersimpan gagal dibaca.", error);
      state.wallpaper = "default";
      saveState();
    }
    render();
  }

  async function restoreTrackUrls() {
    const mediaIds = new Set([...state.tracks, ...state.trash.map(entry => entry.track)].flatMap(track => [track.mediaId, track.coverMediaId]).filter(Boolean));
    for (const id of mediaIds) {
      try {
        const blob = await getMedia(id);
        if (blob) objectUrls.set(id, URL.createObjectURL(blob));
      } catch (error) {
        console.error(`File lagu ${id} tidak dapat dibaca.`, error);
      }
    }
    if (state.wallpaper === "custom") await restoreWallpaper();
    else render();
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", event => handleSubmit(event));
  document.addEventListener("change", event => {
    if (event.target.id === "wallpaper-file") handleWallpaperFile(event);
  });
  searchInput.addEventListener("input", () => render());
  document.querySelector("#volume-bar").addEventListener("input", event => { audio.volume = Number(event.target.value); });
  document.querySelector("#seek-bar").addEventListener("input", event => {
    if (Number.isFinite(audio.duration)) audio.currentTime = audio.duration * Number(event.target.value) / 100;
  });
  audio.volume = 0.75;
  audio.addEventListener("timeupdate", () => {
    document.querySelector("#current-time").textContent = timeLabel(audio.currentTime);
    document.querySelector("#duration").textContent = timeLabel(audio.duration);
    document.querySelector("#seek-bar").value = Number.isFinite(audio.duration) && audio.duration ? String(audio.currentTime / audio.duration * 100) : "0";
  });
  audio.addEventListener("play", updatePlayerButtons);
  audio.addEventListener("pause", updatePlayerButtons);
  audio.addEventListener("ended", () => {
    if (repeat) return playTrack(queue[queueIndex]);
    if (queueIndex < queue.length - 1 || shuffled) nextTrack();
    else updatePlayerButtons();
  });
  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      searchInput.focus();
    } else if (event.key === "Escape") closeModal();
  });

  render();
  restoreTrackUrls();
})();
