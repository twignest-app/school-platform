/* Nestopia · Overview layout: each school can arrange its own Overview page (Settings tab).
   Switched on per school by the platform admin ("ov_custom" in the school's parts). Saved in school_setups.config.overview. */
(function () {
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SECTIONS = { message: "Message for staff", cards: "Key numbers", slt: "School at a glance (leaders only)", progress: "Student progress", events: "Coming up", notes: "Waiting for you", links: "Quick links" };
  const AREAS = { top: "Full width, at the top", left: "Left column (wide)", right: "Right column (narrow)", bottom: "Full width, at the bottom", hidden: "Hidden" };
  const CARDS = { att: "Attendance today", stu: "Active students", obs: "Observations", task: "Waiting for you" };
  const TILES = ["Unit plans", "Objectives taught", "Report comments", "Report cards sent", "SAT scores", "Observations", "Staff away today", "Attendance, last 7 days", "Merits this week", "Inclusion register", "New wellbeing concerns", "Messages to answer"];
  const TONES = { info: "Information (blue)", good: "Celebration (green)", warn: "Important (amber)" };
  const DEF = { sections: [["message", "top"], ["cards", "top"], ["slt", "top"], ["progress", "left"], ["events", "right"], ["notes", "right"], ["links", "right"]],
    cards: Object.keys(CARDS), hiddenCards: [], tiles: TILES.slice(), hiddenTiles: [], message: "", tone: "info", links: [], days: 21, coordinators: false };
  const clone = o => JSON.parse(JSON.stringify(o));
  function norm(c){
    c = Object.assign(clone(DEF), c || {});
    c.sections = (c.sections || []).filter(x => x && SECTIONS[x[0]] && AREAS[x[1]]);
    DEF.sections.forEach(x => { if (!c.sections.some(y => y[0] === x[0])) c.sections.push(x.slice()); });
    c.cards = [...c.cards.filter(k => CARDS[k]), ...Object.keys(CARDS).filter(k => !c.cards.includes(k))];
    c.tiles = [...c.tiles.filter(t => TILES.includes(t)), ...TILES.filter(t => !c.tiles.includes(t))];
    c.links = (c.links || []).filter(l => l && l.label && l.url);
    return c;
  }
  const enabled = school => (school.modules || []).includes("ov_custom");
  const canEdit = (p, school, cfg) => enabled(school) && (["school_lead", "admin"].includes(p.role) || !!p.platform_admin || (cfg.coordinators && p.role === "coordinator"));
  async function load(sb, school){
    let id = null, raw = null;
    try { const r = await sb.from("school_setups").select("id,config").eq("school_id", school.id).order("updated_at", { ascending: false }).limit(1); const row = r.data && r.data[0]; if (row) { id = row.id; raw = row.config && row.config.overview; } } catch (_) {}
    const cfg = norm(raw);
    return { id, cfg, live: enabled(school) ? cfg : norm(null) };   // switched off by the admin: everyone sees the standard layout
  }
  async function save(sb, id, cfg){
    if (!id) throw new Error("Please finish School setup first.");
    const { data: row, error: e1 } = await sb.from("school_setups").select("config").eq("id", id).single(); if (e1) throw e1;
    const c = row.config || {}; c.overview = cfg;
    const { error } = await sb.from("school_setups").update({ config: c }).eq("id", id); if (error) throw error;
  }
  const okUrl = u => /^(https?:\/\/|mailto:|\/|[\w\-]+\.html)/i.test(String(u || "").trim());
  // HTML for the extra blocks
  function messageHtml(cfg){ return cfg.message ? `<section class="ovpanel ovmsg ${esc(cfg.tone)}" data-ov="message"><p style="margin:0;white-space:pre-line">${esc(cfg.message)}</p></section>` : `<section data-ov="message" hidden></section>`; }
  function linksHtml(cfg){ return cfg.links.length ? `<section class="ovpanel" data-ov="links"><h2>Quick links</h2><div class="ovlinks">${cfg.links.filter(l => okUrl(l.url)).map(l => `<a class="ovlink" href="${esc(l.url)}" ${/^https?:/i.test(l.url) ? 'target="_blank" rel="noopener"' : ""}>${esc(l.label)} <span aria-hidden="true">→</span></a>`).join("")}</div></section>` : `<section data-ov="links" hidden></section>`; }
  // move each block into its area
  function arrange(root, cfg){
    const park = root.querySelector("#ovPark"), area = k => root.querySelector(`[data-area="${k}"]`);
    cfg.sections.forEach(([k, a]) => { const el = root.querySelector(`[data-ov="${k}"]`); if (!el) return; (a === "hidden" ? park : area(a)).appendChild(el); });
    const L = area("left"), R = area("right"), grid = root.querySelector(".ovflow");
    const has = el => [...el.children].some(c => !c.hidden);
    if (grid) { grid.style.display = has(L) || has(R) ? "" : "none"; grid.classList.toggle("one", !(has(L) && has(R))); }
    ["top", "bottom"].forEach(k => { const el = area(k); if (el) el.style.display = has(el) ? "" : "none"; });
  }
  function cardsOrder(cfg){ return cfg.cards.filter(k => !cfg.hiddenCards.includes(k)); }

  /* ---------- Settings tab ---------- */
  function settings(app, sb, p, school, ov, back){
    const c = clone(ov.cfg);
    const mv = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
    const arrows = (kind, i, n) => `<span class="ovarr"><button type="button" data-mv="${kind}" data-i="${i}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">↑</button><button type="button" data-mv="${kind}" data-i="${i}" data-d="1" ${i === n - 1 ? "disabled" : ""} aria-label="Move down">↓</button></span>`;
    const draw = () => {
      app.innerHTML = `<div class="ovhead"><div><p class="kicker">Your connected school</p><h1 class="ovtitle">Overview settings</h1><p class="note" style="margin:0">${esc(school.name)} · Arrange the Overview page for everyone in your school.</p></div>${tabs("settings")}</div>
      <section class="ovpanel ovset"><h2>Page layout</h2><p class="note">Choose where each part goes, and use the arrows to change the order. Hidden parts don’t show for anyone.</p>
        ${c.sections.map(([k, a], i) => `<div class="ovrow"><b>${SECTIONS[k]}</b><select data-area-of="${k}">${Object.entries(AREAS).map(([v, l]) => `<option value="${v}" ${a === v ? "selected" : ""}>${l}</option>`).join("")}</select>${arrows("sec", i, c.sections.length)}</div>`).join("")}
        <p class="note" style="margin:10px 0 0">If one column is empty, the other one uses the full width.</p></section>
      <section class="ovpanel ovset"><h2>Key numbers</h2><p class="note">The cards at the top of the page.</p>
        ${c.cards.map((k, i) => `<div class="ovrow"><label><input type="checkbox" data-card="${k}" ${c.hiddenCards.includes(k) ? "" : "checked"}> ${CARDS[k]}</label>${arrows("card", i, c.cards.length)}</div>`).join("")}</section>
      <section class="ovpanel ovset"><h2>School at a glance</h2><p class="note">The tiles leaders see. Tiles for parts your school doesn’t use don’t show anyway.</p>
        ${c.tiles.map((t, i) => `<div class="ovrow"><label><input type="checkbox" data-tile="${esc(t)}" ${c.hiddenTiles.includes(t) ? "" : "checked"}> ${esc(t)}</label>${arrows("tile", i, c.tiles.length)}</div>`).join("")}</section>
      <section class="ovpanel ovset"><h2>Message for staff</h2><p class="note">Shown on everyone’s Overview, for example a reminder or a celebration. Leave it empty to hide it.</p>
        <textarea id="ovMsg" rows="3" maxlength="600" placeholder="For example: Report cards are due to grade leaders by Thursday. Thank you, everyone!">${esc(c.message)}</textarea>
        <label class="ovf">Style <select id="ovTone">${Object.entries(TONES).map(([v, l]) => `<option value="${v}" ${c.tone === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></section>
      <section class="ovpanel ovset"><h2>Quick links</h2><p class="note">Buttons to pages your staff use often, such as the staff handbook or the school website.</p>
        <div id="ovLinks">${c.links.map((l, i) => linkRow(l, i)).join("")}</div><button type="button" class="btn light small" id="ovAddL">+ Add a link</button></section>
      <section class="ovpanel ovset"><h2>Other options</h2>
        <label class="ovf">“Coming up” shows the next <select id="ovDays">${[7, 14, 21, 30].map(d => `<option value="${d}" ${+c.days === d ? "selected" : ""}>${d} days</option>`).join("")}</select></label>
        <label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="ovCo" ${c.coordinators ? "checked" : ""}> Coordinators can also change these settings</label></section>
      <div class="row" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:6px"><button class="btn" id="ovSave">Save and see the Overview</button><button class="btn light" id="ovReset">Back to the standard layout</button><span class="note" id="ovMsgOut"></span></div>`;
      bindTabs(app, back, null);
      app.querySelectorAll("[data-area-of]").forEach(s => s.onchange = () => { c.sections.find(x => x[0] === s.dataset.areaOf)[1] = s.value; });
      app.querySelectorAll("[data-card]").forEach(x => x.onchange = () => { c.hiddenCards = c.hiddenCards.filter(k => k !== x.dataset.card).concat(x.checked ? [] : [x.dataset.card]); });
      app.querySelectorAll("[data-tile]").forEach(x => x.onchange = () => { c.hiddenTiles = c.hiddenTiles.filter(k => k !== x.dataset.tile).concat(x.checked ? [] : [x.dataset.tile]); });
      app.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => { keep(); mv({ sec: c.sections, card: c.cards, tile: c.tiles }[b.dataset.mv], +b.dataset.i, +b.dataset.d); draw(); });
      document.getElementById("ovAddL").onclick = () => { keep(); c.links.push({ label: "", url: "" }); draw(); };
      app.querySelectorAll("[data-rml]").forEach(b => b.onclick = () => { keep(); c.links.splice(+b.dataset.rml, 1); draw(); });
      document.getElementById("ovReset").onclick = () => { if (!confirm("Go back to the standard layout? Your message and links are kept.")) return; const d = norm(null); Object.assign(c, { sections: d.sections, cards: d.cards, hiddenCards: [], tiles: d.tiles, hiddenTiles: [], days: 21 }); keep(true); draw(); };
      document.getElementById("ovSave").onclick = async () => { keep(); const bad = c.links.find(l => (l.label || l.url) && !(l.label && okUrl(l.url)));
        if (bad) return alert("Each quick link needs a name and a web address starting with https://");
        c.links = c.links.filter(l => l.label && l.url);
        const out = document.getElementById("ovMsgOut"); out.textContent = "Saving…";
        try { await save(sb, ov.id, c); ov.cfg = norm(c); ov.live = ov.cfg; back(); } catch (e) { out.textContent = "Not saved: " + (e.message || e); } };
    };
    const linkRow = (l, i) => `<div class="ovrow" data-li="${i}"><input type="text" data-ll value="${esc(l.label)}" placeholder="Name, e.g. Staff handbook" style="max-width:220px"><input type="url" data-lu value="${esc(l.url)}" placeholder="https://…"><button type="button" class="btn light small" data-rml="${i}">Remove</button></div>`;
    const keep = skipText => { const m = document.getElementById("ovMsg"); if (!m) return;
      c.message = m.value.trim(); c.tone = document.getElementById("ovTone").value; c.days = +document.getElementById("ovDays").value || 21; c.coordinators = document.getElementById("ovCo").checked;
      app.querySelectorAll("[data-li]").forEach(r => { const l = c.links[+r.dataset.li]; if (l) { l.label = r.querySelector("[data-ll]").value.trim(); l.url = r.querySelector("[data-lu]").value.trim(); } }); };
    draw(); window.scrollTo(0, 0);
  }
  const tabs = on => `<div class="ovtabs" role="tablist"><button class="ovtab" role="tab" data-ovt="home" aria-selected="${on === "home"}">Overview</button><button class="ovtab" role="tab" data-ovt="settings" aria-selected="${on === "settings"}">⚙ Settings</button></div>`;
  function bindTabs(app, toHome, toSettings){ app.querySelectorAll("[data-ovt]").forEach(b => b.onclick = () => { if (b.dataset.ovt === "home" && toHome) toHome(); if (b.dataset.ovt === "settings" && toSettings) toSettings(); }); }

  const st = document.createElement("style");
  st.textContent = `.ovhead{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
  .ovtabs{display:flex;gap:6px}.ovtab{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:8px 16px;font:inherit;font-weight:800;cursor:pointer;color:var(--ink)}
  .ovtab[aria-selected="true"]{background:var(--navy,#2B2F5B);color:#fff;border-color:transparent}
  .ovstack{display:grid;gap:18px;margin-bottom:18px}.ovstack>.ovcards{margin-bottom:0}.ovstack>[hidden]{display:none}
  .ovflow{margin-bottom:18px}.ovflow.one{grid-template-columns:1fr}
  .ovmsg{border-left:6px solid #4E6FB8;font-size:17px;font-weight:700}.ovmsg.good{border-left-color:#3F8A5B}.ovmsg.warn{border-left-color:#B07A1E}
  .ovlinks{display:flex;flex-wrap:wrap;gap:8px}.ovlink{border:1px solid var(--line);border-radius:999px;padding:8px 14px;font-weight:800;text-decoration:none;color:var(--ink)}.ovlink:hover{border-color:var(--ink)}
  .ovset{margin-bottom:16px}.ovrow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid var(--line)}.ovrow:last-child{border-bottom:0}
  .ovrow>b,.ovrow>label{flex:1;min-width:200px;font-weight:700}.ovrow select,.ovrow input[type=text],.ovrow input[type=url]{flex:1;min-width:160px}
  .ovarr{display:inline-flex;gap:4px}.ovarr button{border:1px solid var(--line);background:var(--card);border-radius:8px;width:34px;height:32px;cursor:pointer;font-weight:800}.ovarr button:disabled{opacity:.3;cursor:default}
  .ovset textarea{width:100%}.ovf{display:flex;gap:8px;align-items:center;margin-top:10px;font-weight:700}`;
  document.head.appendChild(st);

  window.NestOV = { load, save, norm, enabled, canEdit, arrange, messageHtml, linksHtml, cardsOrder, settings, tabs, bindTabs, SECTIONS, TILES };
})();
