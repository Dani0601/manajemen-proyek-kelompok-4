(function () {
  "use strict";

  const root = document.getElementById("transfer");
  if (!root) return;

  const $ = (id) => document.getElementById(id);
  const el = {
    q: $("tf-q"), team: $("tf-team"), type: $("tf-type"),
    wrap: $("tf-table-wrap"), body: $("tf-body"), pager: $("tf-pager"),
    skeleton: $("tf-skeleton"), empty: $("tf-empty"), error: $("tf-error"),
    loading: $("tf-loading"), retry: $("tf-retry"),
  };

  const PAGE_SIZE = 5;
  const FETCH_LIMIT = 100;   // batas maksimum BE per request
  const MAX_FETCH_PAGES = 10;
  const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const TYPE_LABEL = { transfer: "Transfer", loan: "Loan" };

  const state = { all: [], page: 1 };

  // ---------- Util ----------
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));

  // "2026-10-27" -> "27 Oktober 2026"
  function fmtDate(v) {
    const d = new Date(`${String(v || "").slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime()) ? "-" : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  // ---------- Ambil data ----------
  // Mengambil semua transfer. Normalnya 1 request (84 data < 100).
  async function fetchAll() {
    let page = 1;
    let totalPages = 1;
    let all = [];
    do {
      const body = await window.ApiClient.getTransfers({ page, limit: FETCH_LIMIT });
      all = all.concat(Array.isArray(body?.transfers) ? body.transfers : []);
      totalPages = Number(body?.pagination?.total_pages) || 1;
      page += 1;
    } while (page <= totalPages && page <= MAX_FETCH_PAGES);
    return all;
  }

  // Daftar tim untuk dropdown (dari /teams, bukan dari data transfer,
  // karena banyak tim di data transfer tidak punya team_id)
  async function fetchTeams() {
    const body = await window.ApiClient.getTeams();
    const list = Array.isArray(body) ? body : (body?.teams ?? body?.data ?? []);
    return list
      .map((t) => ({ id: t.team_id ?? t.id, name: t.team_name ?? t.name ?? "" }))
      .filter((t) => t.id !== undefined && t.id !== null && t.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ---------- Normalisasi ----------
  function logoOf(t) {
    if (!t) return "";
    if (t.logo_url) return t.logo_url;
    try { return window.TeamAssets?.logo(t) || ""; } catch (e) { return ""; }
  }

  function normalizeTeam(t) {
    return {
      id: t?.team_id ?? null,
      name: t?.team_name || "-",
      code: t?.team_code || "",
      logo: logoOf(t),
    };
  }

  function normalize(list) {
    return list
      .map((t) => ({
        id: t.transfer_id,
        player: t.player?.player_name || "-",
        playerId: t.player?.player_id ?? null,
        photo: t.player?.player_photo_url || "",
        from: normalizeTeam(t.from_team),
        to: normalizeTeam(t.to_team),
        type: t.transfer_type || "",
        date: t.transfer_date || "",
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id);
  }

  // ---------- Filter ----------
  function filtered() {
    const q = el.q.value.trim().toLowerCase();
    const team = el.team.value;
    const type = el.type.value;
    return state.all.filter((t) =>
      (!q || t.player.toLowerCase().includes(q)) &&
      (!team || String(t.from.id) === team || String(t.to.id) === team) &&
      (!type || t.type === type));
  }

  // ---------- Render ----------
  const imgTag = (cls, src) =>
    `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" onerror="this.onerror=null;this.style.visibility='hidden'">`;

  function photoCell(t) {
    if (t.photo) return imgTag("tf-photo", t.photo);
    return `<span class="tf-photo tf-photo--empty" aria-hidden="true">${esc(t.player.charAt(0).toUpperCase())}</span>`;
  }

  function teamCell(t) {
    const logo = t.logo ? imgTag("tf-logo", t.logo) : "";
    return `<span class="tf-cell">${logo}<span class="tf-cell__name">${esc(t.name)}</span></span>`;
  }


  function row(t) {
    const label = TYPE_LABEL[t.type] || t.type || "-";
    return `
      <tr>
        <td data-label="Pemain"><span class="tf-cell tf-player">${photoCell(t)}<span class="tf-player__text"><span class="tf-cell__name">${esc(t.player)}</span></span></span></td>
        <td data-label="Tim Asal">${teamCell(t.from)}</td>
        <td data-label="Tim Baru">${teamCell(t.to)}</td>
        <td data-label="Jenis Transfer"><span class="tf-badge">${esc(label)}</span></td>
        <td data-label="Tanggal">${esc(fmtDate(t.date))}</td>
      </tr>`;
  }

  // Daftar nomor halaman ringkas: 1 ... 4 5 6 ... 17
  function pageList(current, total) {
    const set = new Set([1, total, current - 1, current, current + 1]);
    const nums = [...set].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
    const out = [];
    nums.forEach((n, i) => {
      if (i > 0 && n - nums[i - 1] > 1) out.push("...");
      out.push(n);
    });
    return out;
  }

  const CHEV_L = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const CHEV_R = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';

  function renderPager(totalPages) {
    if (totalPages <= 1) { el.pager.hidden = true; el.pager.innerHTML = ""; return; }
    el.pager.hidden = false;

    const num = (p) =>
      `<button type="button" class="tf-pager__btn" data-page="${p}"${p === state.page ? ' aria-current="page"' : ""}>${p}</button>`;
    const arrow = (cls, icon, page, label, off) =>
      `<button type="button" class="tf-pager__arrow ${cls}" data-page="${page}" aria-label="${label}"${off ? " disabled" : ""}>${icon}</button>`;

    let html = arrow("tf-pager__arrow--prev", CHEV_L, state.page - 1, "Halaman sebelumnya", state.page === 1);
    pageList(state.page, totalPages).forEach((p) => {
      html += p === "..." ? '<span class="tf-pager__gap" aria-hidden="true">&hellip;</span>' : num(p);
    });
    html += arrow("tf-pager__arrow--next", CHEV_R, state.page + 1, "Halaman berikutnya", state.page === totalPages);
    el.pager.innerHTML = html;
  }

  function render() {
    const rows = filtered();
    if (rows.length === 0) { setView("empty"); return; }

    const totalPages = Math.ceil(rows.length / PAGE_SIZE);
    state.page = Math.min(state.page, totalPages);
    const start = (state.page - 1) * PAGE_SIZE;
    el.body.innerHTML = rows.slice(start, start + PAGE_SIZE).map(row).join("");
    renderPager(totalPages);
    setView("ready");
  }

  // ---------- State tampilan ----------
  function setView(name) {
    root.classList.toggle("is-loading", name === "loading");
    root.dataset.state = name;
    el.wrap.hidden = name !== "ready";
    el.skeleton.hidden = name !== "loading";
    el.loading.hidden = name !== "loading";
    el.empty.hidden = name !== "empty";
    el.error.hidden = name !== "error";
    if (name === "loading" && !el.skeleton.firstChild) {
      el.skeleton.innerHTML =
        '<div class="tf-skel__head">' + '<span class="tf-skel__cell"></span>'.repeat(5) + "</div>" +
        '<div class="tf-skel__row"></div>'.repeat(6);
    }
  }

  function fillFilters(teams) {
    el.team.innerHTML = '<option value="">Semua Tim</option>' +
      teams.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("");
    el.type.innerHTML = '<option value="">Semua Jenis</option>' +
      Object.entries(TYPE_LABEL).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join("");
    el.team.disabled = false;
    el.type.disabled = false;
    ddTeam.build();   // <-- tambahkan
    ddType.build();   // <-- tambahkan
  }
    // ---------- Dropdown custom (popup selebar field) ----------
  // <select> asli tetap dipakai (disembunyikan) supaya filter() & event change tidak berubah.
  function makeDropdown(select) {
    const wrap = document.createElement("div");
    wrap.className = "tf-dd";
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add("tf-dd__native");
    select.tabIndex = -1;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tf-dd__btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    wrap.appendChild(btn);

    const list = document.createElement("ul");
    list.className = "tf-dd__list";
    list.setAttribute("role", "listbox");
    list.hidden = true;
    wrap.appendChild(list);

    const close = () => { list.hidden = true; btn.setAttribute("aria-expanded", "false"); };
    const open = () => {
      if (btn.disabled) return;
      list.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      list.querySelector(".is-selected")?.scrollIntoView({ block: "nearest" });
    };

    function build() {
      list.innerHTML = Array.from(select.options).map((o, i) =>
        `<li role="option" data-value="${esc(o.value)}" aria-selected="${i === select.selectedIndex}"` +
        `${i === select.selectedIndex ? ' class="is-selected"' : ""}>${esc(o.textContent)}</li>`
      ).join("");
      btn.textContent = select.options[select.selectedIndex]?.textContent || "";
      btn.disabled = select.disabled;
    }

    btn.addEventListener("click", () => (list.hidden ? open() : close()));
    list.addEventListener("click", (e) => {
      const li = e.target.closest("li");
      if (!li) return;
      select.value = li.dataset.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      build();
      close();
      btn.focus();
    });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { close(); btn.focus(); }
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) close(); });

    build();
    return { build };
  }

  const ddTeam = makeDropdown(el.team);
  const ddType = makeDropdown(el.type);

  // ---------- Muat halaman ----------
  async function load() {
    setView("loading");
    try {
      // Daftar tim gagal dimuat bukan alasan menutup halaman: dropdown tetap "Semua Tim"
      const [list, teams] = await Promise.all([
        fetchAll(),
        fetchTeams().catch((e) => { console.warn("[Transfer] daftar tim", e); return []; }),
      ]);
      state.all = normalize(list);
      state.page = 1;
      fillFilters(teams);
      if (state.all.length === 0) { setView("empty"); return; }
      render();
    } catch (err) {
      console.error("[Transfer]", err);
      setView("error");
    }
  }

  // ---------- Event ----------
  const onFilter = () => { state.page = 1; render(); };
  el.q.addEventListener("input", onFilter);
  el.team.addEventListener("change", onFilter);
  el.type.addEventListener("change", onFilter);
  el.pager.addEventListener("click", (e) => {
    const b = e.target.closest("[data-page]");
    if (!b || b.disabled) return;
    state.page = Number(b.dataset.page);
    render();
  });
  el.retry.addEventListener("click", load);

  if (!window.ApiClient || typeof window.ApiClient.getTransfers !== "function") {
    console.error("[Transfer] ApiClient.getTransfers belum tersedia. Periksa api-client.js.");
    setView("error");
    return;
  }

  window.TransferPage = { load, setView };
  load();
})();