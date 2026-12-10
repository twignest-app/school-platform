/* ===== Nestopia · Move from another system =====
   One import for a school's whole student list exported from iSAMS, Engage, SIMS, Phidi or any system that saves
   Excel or CSV. The school matches its columns to Nestopia (most are recognised automatically), checks a preview,
   then Nestopia creates the classes and students and adds family contacts and health notes.
   Nothing is saved until the school presses Import. */
(function () {
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const norm = v => String(v ?? "").toLowerCase().replace(/[\s\-_.:#()\/]/g, "");
  const txt = v => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? "")).replace(/\s+/g, " ").trim();

  /* Nestopia fields, with the column names other systems use for them (iSAMS, Engage, SIMS, Phidi, Excel lists). */
  const F = [
    ["Student", [
      ["first", "First name", /^(first ?name|forename|given ?name|legal ?forename|pupil ?forename|student ?first ?name)$/],
      ["last", "Last name", /^(last ?name|surname|family ?name|legal ?surname|pupil ?surname|student ?last ?name)$/],
      ["full", "Full name (if there is no first and last name)", /^(full ?name|student ?name|pupil ?name|name|display ?name)$/],
      ["ar", "Arabic name", /arabic|عربي|^الاسم/],
      ["sn", "Student ID", /^(student ?(id|no|number|code)|pupil ?(id|no|number)|school ?(id|code|no|number)|admission ?(no|number)|adno|id|emis|esis|upn|sims ?id|isams ?id)$/],
      ["gender", "Gender", /^(gender|sex|الجنس)$/],
      ["dob", "Date of birth", /^(dob|date ?of ?birth|birth ?date|birthday|d\.?o\.?b\.?)$/],
      ["nat", "Nationality", /^(nationality|nationality ?1|first ?nationality|الجنسية)$/],
      ["emirati", "Emirati (yes or no)", /^(emirati|uae ?national|is ?emirati)$/]]],
    ["Class", [
      ["cls", "Class", /^(class|form|form ?group|tutor ?group|reg ?group|registration ?group|section|homeroom|class ?name|division)$/],
      ["grade", "Grade or year group", /^(grade|grade or year group|year|year ?group|nc ?year|national ?curriculum ?year|grade ?level|school ?year|level)$/]]],
    ["Family", [
      ["p1n", "Parent 1 name", /^(parent ?1|contact ?1|primary ?contact|mother|mum|guardian ?1)( ?(full )?name)?$|^(mother|parent ?1|contact ?1).*name$/],
      ["p1r", "Parent 1 relation", /^(parent ?1|contact ?1|primary ?contact).*(relation|relationship)$/],
      ["p1p", "Parent 1 phone", /^(parent ?1|contact ?1|primary ?contact|mother|mum).*(mobile|phone|tel|telephone)$/],
      ["p1e", "Parent 1 email", /^(parent ?1|contact ?1|primary ?contact|mother|mum).*e ?mail$/],
      ["p2n", "Parent 2 name", /^(parent ?2|contact ?2|secondary ?contact|father|dad|guardian ?2)( ?(full )?name)?$|^(father|parent ?2|contact ?2).*name$/],
      ["p2r", "Parent 2 relation", /^(parent ?2|contact ?2|secondary ?contact).*(relation|relationship)$/],
      ["p2p", "Parent 2 phone", /^(parent ?2|contact ?2|secondary ?contact|father|dad).*(mobile|phone|tel|telephone)$/],
      ["p2e", "Parent 2 email", /^(parent ?2|contact ?2|secondary ?contact|father|dad).*e ?mail$/],
      ["addr", "Home address", /^(address|home ?address|address ?1|residential ?address)$/]]],
    ["Health", [
      ["al", "Allergies", /allerg/],
      ["co", "Medical conditions", /^(medical|medical ?conditions?|conditions?|medical ?notes)$/],
      ["me", "Medication", /^medicat/],
      ["di", "Dietary needs", /diet/],
      ["en", "Emergency contact", /^emergency ?(contact)?( ?name)?$/],
      ["ep", "Emergency phone", /^emergency.*(phone|mobile|tel)$/]]]];
  const ALL = F.flatMap(g => g[1]);

  let X, S = { step: "start" };   /* X: what the page passed in. S: this import. */

  async function loadXLSX() {
    if (window.XLSX) return;
    await new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      sc.onload = res; sc.onerror = () => rej(new Error("Couldn’t load the Excel reader. Check your internet connection and try again.")); document.head.appendChild(sc); });
  }
  const pageAll = async build => { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await build().range(f, f + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; };
  const grades = () => (X.setup.config && X.setup.config.grades) || [];
  function matchGrade(v) {
    const n = norm(v); if (!n) return null; const G = grades();
    let g = G.find(x => norm(x.name) === n); if (g) return g;
    const d = (n.match(/^(?:grade|year|yr|y|g|nc|ncyear)?(\d{1,2})$/) || [])[1];
    if (d) g = G.find(x => norm(x.name) === "grade" + d || norm(x.name) === "year" + d) || G.find(x => (norm(x.name).match(/(\d{1,2})$/) || [])[1] === d); if (g) return g;
    if (/^(kg|fs|foundation|reception|prek|pk|nursery)/.test(n)) return G.find(x => norm(x.name).startsWith(n.slice(0, 3))) || null;
    return G.find(x => norm(x.name).endsWith(n) && n.length >= 2) || null;
  }
  /* a class like "2A" or "Y3 Blue" tells us the grade when there is no grade column */
  const gradeFromClass = c => { const n = norm(c), m = n.match(/^(?:grade|year|yr|y|g)?(\d{1,2})[a-z]*$/) || n.match(/^(kg\d|fs\d|prek|pk)/); return m ? matchGrade(m[1]) : null; };
  function ymd(v) {
    if (!v) return null; if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const s = String(v).trim(); let m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;   /* day first, as in the UAE and UK */
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s); return isNaN(d) ? null : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  const genderOf = v => { const g = norm(v); return /^(b|boy|m|male|ذكر)$/.test(g) ? "boy" : /^(g|girl|f|female|أنثى)$/.test(g) ? "girl" : null; };
  const yesNo = v => { const g = norm(v); return /^(yes|y|true|1|نعم)$/.test(g) ? true : /^(no|n|false|0|لا)$/.test(g) ? false : null; };
  const isUAE = n => /emirat|^uae$|unitedarabemirates|إمارات/.test(norm(n));

  async function readFile(file) {
    await loadXLSX();
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "", raw: true });
    /* the heading row is the first of the first 15 rows with at least 3 filled cells */
    const hi = rows.slice(0, 15).findIndex(r => r.filter(c => txt(c)).length >= 3);
    if (hi < 0) throw new Error("I couldn’t find a heading row. The first row of the file should hold the column names, for example Forename, Surname, Form, Year.");
    const head = rows[hi].map(h => txt(h)), data = rows.slice(hi + 1).filter(r => r.some(c => txt(c)));
    if (!data.length) throw new Error("The file has column names but no students under them.");
    const map = {}, used = new Set();
    ALL.forEach(([k, , re]) => { const i = head.findIndex((h, j) => !used.has(j) && h && re.test(h.toLowerCase().replace(/[_.]/g, " ").replace(/\s+/g, " ").trim())); if (i >= 0) { map[k] = i; used.add(i); } });
    if (map.first != null && map.full != null) delete map.full;
    S = { step: "map", file: file.name, head, data, hrow: hi + 1, map, update: true };
  }

  /* turn every row into a student, using the column matching */
  function build() {
    const { head, data, map } = S, get = (r, k) => map[k] == null ? "" : txt(r[map[k]]);
    const rel = k => { const h = map[k] == null ? "" : head[map[k]].toLowerCase(); return /mother|mum/.test(h) ? "Mother" : /father|dad/.test(h) ? "Father" : ""; };
    const byNo = new Map(S.existing.filter(s => s.student_number).map(s => [norm(s.student_number), s]));
    const usedNo = new Set(S.existing.map(s => norm(s.student_number)).filter(Boolean));
    const nums = [...usedNo].filter(x => /^\d+$/.test(x)).map(Number);
    let next = nums.length ? Math.max(...nums) + 1 : Number(String(X.setup.year || new Date().getFullYear()).slice(0, 4) + "001");
    const newId = () => { while (usedNo.has(String(next))) next++; usedNo.add(String(next)); return String(next++); };
    const seenNo = new Set(), out = [];
    data.forEach((r, i) => {
      const first = get(r, "first"), last = get(r, "last"), name = (map.first != null ? [first, last].join(" ") : get(r, "full")).replace(/\s+/g, " ").trim();
      const cls = get(r, "cls"), gv0 = get(r, "grade");
      /* UK year numbers are one ahead of UAE grades (NC Year 3 = Grade 2) when the school ticks that box */
      const shift = v => { const m = String(v).match(/^(\D*?)(\d{1,2})$/); return S.shift && m ? "Grade " + (Number(m[2]) - 1) : v; }, gv = shift(gv0);
      const existingCls = X.classes().find(c => norm(c.name) === norm(cls));
      const grade = existingCls ? grades().find(g => String(g.id) === String(existingCls.grade_id)) : (matchGrade(gv) || (S.shift ? matchGrade(shift((norm(cls).match(/^(?:grade|year|yr|y|g)?(\d{1,2})/) || [])[1] || "")) : gradeFromClass(cls)));
      let sn = get(r, "sn"), problem = "";
      if (!name) problem = "No name"; else if (!cls) problem = "No class"; else if (!grade) problem = gv0 ? `Grade “${gv0}” isn’t in your school setup` : `Can’t tell the grade for class “${cls}”`;
      else if (sn && seenNo.has(norm(sn))) problem = `Student ID ${sn} is used twice in the file`;
      if (sn) seenNo.add(norm(sn));
      const match = problem ? null : ((sn && byNo.get(norm(sn))) || S.existing.find(s => norm(s.full_name) === norm(name) && existingCls && String(s.class_id) === String(existingCls.id)) || null);
      if (!problem && !match && !sn) sn = newId(); else if (!problem && !match && sn && usedNo.has(norm(sn)) && !byNo.get(norm(sn))) usedNo.add(norm(sn));
      const g = genderOf(get(r, "gender")), nat = get(r, "nat"), em = map.emirati != null ? yesNo(get(r, "emirati")) : (nat ? isUAE(nat) : null);
      const contacts = [1, 2].map(n => ({ name: get(r, `p${n}n`), relation: get(r, `p${n}r`) || rel(`p${n}n`) || rel(`p${n}p`) || rel(`p${n}e`), phone: get(r, `p${n}p`), email: get(r, `p${n}e`).toLowerCase() })).filter(x => x.name || x.phone || x.email);
      const med = { allergies: get(r, "al"), conditions: get(r, "co"), medication: get(r, "me"), dietary: get(r, "di"), en: get(r, "en"), ep: get(r, "ep") };
      out.push({ row: S.hrow + i + 1, name, first: map.first != null ? first : "", last: map.first != null ? last : "", ar: get(r, "ar"), sn, cls, grade, existingCls, match, problem,
        det: { gender: g, dob: ymd(map.dob == null ? "" : r[map.dob]), nationality: nat || null, emirati: em }, contacts, addr: get(r, "addr"),
        med: Object.values(med).some(Boolean) ? med : null });
    });
    S.rows = out;
    S.newClasses = [...new Map(out.filter(x => !x.problem && !x.existingCls).map(x => [norm(x.cls), { name: x.cls, grade: x.grade }])).values()];
  }

  function render() {
    const el = X.el;
    if (S.step === "start") {
      el.innerHTML = `<div class="card"><h2>Move your students from another system</h2>
        <p style="margin-top:0">Bring in your whole school from iSAMS, Engage, SIMS, Phidi or any system that can save an Excel or CSV file. Nestopia creates the classes and students, and adds family contacts and health notes. You check everything before it is saved.</p>
        <div class="two"><div class="box"><h3>From iSAMS</h3><p class="note" style="margin:0">Open <b>Student Manager</b> and use the <b>Export Manager</b> to export current students as Excel or CSV. Include: Forename, Surname, School ID, Form, NC Year, Gender, Date of Birth, Nationality, and the contacts’ names, mobiles and emails.</p></div>
          <div class="box"><h3>From any other system</h3><p class="note" style="margin:0">Export your current students to Excel or CSV with one row per student. Column names don’t need to match Nestopia: you match them in the next step. Or fill in <a href="#" id="tpl">the Nestopia template</a>.</p></div></div>
        <div class="row" style="margin-top:14px"><label class="btn" style="cursor:pointer">Choose the file<input type="file" id="mvf" accept=".xlsx,.xls,.csv" hidden></label><span class="note" id="mvm"></span></div>
        <p class="note" style="margin-bottom:0">Only bring in data the school has agreed to move. The file is read in your browser; only the students you import are saved to your school’s Nestopia.</p></div>`;
      el.querySelector("#tpl").onclick = async e => { e.preventDefault(); await loadXLSX(); const ws = XLSX.utils.aoa_to_sheet([ALL.filter(f => f[0] !== "full").map(f => f[1].replace(/ \(.*\)$/, "")), ["Layla", "Hassan", "ليلى حسن", "20145", "Girl", "14/03/2019", "Egyptian", "No", "2A", "Grade 2", "Mona Hassan", "Mother", "0501234567", "mona@example.com", "Ahmed Hassan", "Father", "0507654321", "ahmed@example.com", "Ajman", "Peanuts", "", "", "", "", ""]]);
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Students"); XLSX.writeFile(wb, "Nestopia student import template.xlsx"); };
      el.querySelector("#mvf").onchange = async e => { const f = e.target.files[0]; if (!f) return; const m = el.querySelector("#mvm"); m.textContent = "Reading the file…";
        try { await readFile(f); render(); } catch (err) { m.innerHTML = `<span style="color:var(--red);font-weight:700">${esc(err.message)}</span>`; } };
      return;
    }
    if (S.step === "map") {
      const ex = S.data[0] || [], opt = k => `<option value="">Not in my file</option>${S.head.map((h, i) => h ? `<option value="${i}" ${S.map[k] === i ? "selected" : ""}>${esc(h)}</option>` : "").join("")}`;
      const found = Object.keys(S.map).length;
      el.innerHTML = `<div class="card"><h2>Match your columns</h2><p class="note" style="margin-top:0"><b>${esc(S.file)}</b> · ${S.data.length} rows · ${found} of ${S.head.filter(Boolean).length} columns recognised. Check each one, and choose any that weren’t found.</p>
        ${F.map(([g, list]) => `<h3 style="margin:16px 0 6px;color:var(--plum)">${g}</h3><div class="tablewrap"><table class="reg"><tr><th style="width:34%">In Nestopia</th><th style="width:34%">Column in your file</th><th>First row</th></tr>
          ${list.map(([k, l]) => `<tr><td><b>${esc(l)}</b>${["cls"].includes(k) ? ' <span class="note">(needed)</span>' : ""}</td><td><select data-k="${k}" style="width:100%">${opt(k)}</select></td><td class="note" data-ex="${k}">${S.map[k] != null ? esc(txt(ex[S.map[k]])) : ""}</td></tr>`).join("")}</table></div>`).join("")}
        <label class="checks" style="margin:12px 0 0"><input type="checkbox" id="mvs" ${S.shift ? "checked" : ""}> The year numbers in my file are UK years, one ahead of our grades (for example NC Year 3 = Grade 2)</label>
        <p class="note">A name is needed: either First name and Last name, or Full name. If there is no Student ID column, Nestopia gives each new student the next number.</p>
        <div class="row" style="margin-top:12px"><button class="btn" id="mvn">Check the students</button><button class="btn ghost" id="mvb">Choose a different file</button><span class="note" id="mvm"></span></div></div>`;
      el.querySelectorAll("[data-k]").forEach(s => s.onchange = () => { const k = s.dataset.k; if (s.value === "") delete S.map[k]; else S.map[k] = Number(s.value); el.querySelector(`[data-ex="${k}"]`).textContent = s.value === "" ? "" : txt(ex[Number(s.value)]); });
      el.querySelector("#mvs").onchange = e => { S.shift = e.target.checked; };
      el.querySelector("#mvb").onclick = () => { S = { step: "start" }; render(); };
      el.querySelector("#mvn").onclick = async () => {
        const m = el.querySelector("#mvm");
        if (S.map.cls == null) { m.innerHTML = '<span style="color:var(--red);font-weight:700">Choose the column that holds the class.</span>'; return; }
        if (S.map.first == null && S.map.full == null) { m.innerHTML = '<span style="color:var(--red);font-weight:700">Choose the name columns: First name, or Full name.</span>'; return; }
        m.textContent = "Checking against the students already in Nestopia…";
        try { S.existing = await pageAll(() => X.sb.from("students").select("id,full_name,student_number,class_id,archived").eq("school_id", X.school.id).order("id")); }
        catch (err) { m.textContent = err.message; return; }
        S.existing = S.existing.filter(s => !s.archived); build(); S.step = "check"; render(); };
      return;
    }
    if (S.step === "check") {
      const ok = S.rows.filter(x => !x.problem), bad = S.rows.filter(x => x.problem), add = ok.filter(x => !x.match), upd = ok.filter(x => x.match);
      const auto = add.filter(x => S.map.sn == null || !txt(S.data[x.row - S.hrow - 1][S.map.sn])).length, fam = ok.filter(x => x.contacts.length).length, med = ok.filter(x => x.med).length;
      el.innerHTML = `<div class="card"><h2>Check before importing</h2><p class="note" style="margin-top:0">From <b>${esc(S.file)}</b>. Nothing has been saved yet.</p>
        <div class="metrics"><div class="metric"><span>New students</span><b>${add.length}</b></div><div class="metric"><span>New classes</span><b>${S.newClasses.length}</b></div>
          <div class="metric"><span>Already in Nestopia</span><b>${upd.length}</b></div><div class="metric"><span>With family contacts</span><b>${fam}</b></div><div class="metric"><span>With health notes</span><b>${med}</b></div></div>
        ${S.newClasses.length ? `<p style="margin:0 0 8px"><b>Classes to create:</b> ${S.newClasses.map(c => `${esc(c.name)} <span class="note">(${esc(c.grade.name)})</span>`).join(", ")}</p>` : ""}
        ${auto ? `<p class="note">${auto} new student${auto === 1 ? " has" : "s have"} no Student ID in the file and will get the next number.</p>` : ""}
        ${upd.length ? `<label class="checks" style="margin:6px 0 10px"><input type="checkbox" id="mvu" ${S.update ? "checked" : ""}> Update the ${upd.length} student${upd.length === 1 ? "" : "s"} already in Nestopia with the class and details in this file (blank cells never replace what’s there, and their family contacts and health notes are only added if they have none)</label>` : ""}
        ${bad.length ? `<div class="msg">${bad.length} row${bad.length === 1 ? "" : "s"} can’t be imported and will be skipped:</div><div class="tablewrap"><table class="reg"><tr><th>Row</th><th>Name</th><th>Class</th><th>Problem</th></tr>${bad.slice(0, 40).map(x => `<tr><td>${x.row}</td><td>${esc(x.name)}</td><td>${esc(x.cls)}</td><td>${esc(x.problem)}</td></tr>`).join("")}</table></div>${bad.length > 40 ? `<p class="note">…and ${bad.length - 40} more.</p>` : ""}<p class="note">To fix them, correct the file (or add the missing grade in School setup) and start again.</p>` : ""}
        <h3 style="margin:16px 0 6px">First students</h3><div class="tablewrap"><table class="reg"><tr><th>Name</th><th>Student ID</th><th>Class</th><th class="hide-sm">Born</th><th class="hide-sm">Parent 1</th><th></th></tr>
          ${ok.slice(0, 15).map(x => `<tr><td><b>${esc(x.name)}</b>${x.ar ? `<br><span dir="rtl" class="note">${esc(x.ar)}</span>` : ""}</td><td>${esc(x.match ? x.match.student_number || "" : x.sn)}</td><td>${esc(x.cls)} <span class="note">${esc(x.grade.name)}</span></td><td class="hide-sm">${x.det.dob ? esc(new Date(x.det.dob + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })) : ""}</td><td class="hide-sm">${esc((x.contacts[0] || {}).name || "")}</td><td><span class="cnt ${x.match ? "none" : "ok"}">${x.match ? "Already added" : "New"}</span></td></tr>`).join("")}</table></div>
        ${ok.length > 15 ? `<p class="note">…and ${ok.length - 15} more.</p>` : ""}
        <p class="note">Students already in Nestopia who aren’t in this file are left as they are. After importing, parent portal invitations are made for the new families, and the students are sent to your ThinkNest platforms.</p>
        <div class="row" style="margin-top:12px"><button class="btn" id="mvi" ${add.length || S.newClasses.length || upd.length ? "" : "disabled"}>Import ${add.length} student${add.length === 1 ? "" : "s"}</button><button class="btn ghost" id="mvb">Back to the columns</button><span class="note" id="mvm"></span></div></div>`;
      const u = el.querySelector("#mvu"); if (u) u.onchange = () => { S.update = u.checked; };
      el.querySelector("#mvb").onclick = () => { S.step = "map"; render(); };
      el.querySelector("#mvi").onclick = () => run(el.querySelector("#mvi"), el.querySelector("#mvm"));
      return;
    }
    if (S.step === "done") {
      const r = S.result;
      el.innerHTML = `<div class="card"><h2>Import finished</h2>
        <p class="okmsg">Added ${r.added} student${r.added === 1 ? "" : "s"}${r.classes ? ` and ${r.classes} class${r.classes === 1 ? "" : "es"}` : ""}${r.updated ? `, and updated ${r.updated} already in Nestopia` : ""}.${r.contacts ? ` Family contacts saved for ${r.contacts}.` : ""}${r.medical ? ` Health notes saved for ${r.medical}.` : ""}</p>
        ${r.warn.length ? `<div class="msg">${r.warn.map(esc).join("<br>")}</div>` : ""}
        <p class="note">Next: check the classes in <a href="#classes">Classes and allocation</a>, then send parent portal invitations from <a href="parents.html">Parents</a>.</p>
        <div class="row"><a class="btn" href="#classes">Classes and allocation</a><a class="btn ghost" href="students.html">Students</a><button class="btn ghost" id="mva">Import another file</button></div></div>`;
      el.querySelector("#mva").onclick = () => { S = { step: "start" }; render(); };
    }
  }

  async function run(btn, msg) {
    btn.disabled = true; const sb = X.sb, sid = X.school.id, now = () => new Date().toISOString();
    const ok = S.rows.filter(x => !x.problem), add = ok.filter(x => !x.match), upd = S.update ? ok.filter(x => x.match) : [], warn = [];
    const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== "" && v !== undefined));
    try {
      if (S.newClasses.length) { msg.textContent = "Creating classes…";
        const { error } = await sb.from("classes").insert(S.newClasses.map(c => ({ school_id: sid, year: X.setup.year, grade_id: c.grade.id, name: c.name }))); if (error) throw error; }
      let cq = sb.from("classes").select("id,name,grade_id").eq("school_id", sid); if (X.setup.year) cq = cq.eq("year", X.setup.year);
      const cls = (await cq).data || [], cid = n => (cls.find(c => norm(c.name) === norm(n)) || {}).id;
      /* new students, 400 at a time; if the student details step hasn't been run yet, save names and classes only */
      let withDet = true;
      const rowOf = x => Object.assign({ school_id: sid, class_id: cid(x.cls), full_name: x.name, first_name: x.first || null, last_name: x.first ? (x.last || null) : null, student_number: x.sn, arabic_name: x.ar || null, groups: [] }, withDet ? clean(x.det) : {});
      for (let i = 0; i < add.length; i += 400) {
        let { error } = await sb.from("students").insert(add.slice(i, i + 400).map(rowOf));
        if (error && withDet && /gender|dob|nationality|emirati|column/i.test(error.message)) { withDet = false; warn.push("Gender, date of birth and nationality weren’t saved: please run the student details database step, then import the file again to add them."); ({ error } = await sb.from("students").insert(add.slice(i, i + 400).map(rowOf))); }
        if (error) throw error; msg.textContent = `Adding students… ${Math.min(i + 400, add.length)} of ${add.length}`; }
      let updated = 0;
      for (const x of upd) { const ch = Object.assign(clean({ class_id: cid(x.cls), first_name: x.first, last_name: x.first ? x.last : null, arabic_name: x.ar }), withDet ? clean(x.det) : {});
        if (!x.match.student_number && x.sn) ch.student_number = x.sn;
        const { error } = await sb.from("students").update(ch).eq("id", x.match.id); if (error) warn.push(`${x.name}: ${error.message}`); else updated++;
        if (updated % 50 === 0) msg.textContent = `Updating students… ${updated} of ${upd.length}`; }
      /* family contacts and health notes */
      const all = await pageAll(() => sb.from("students").select("id,student_number").eq("school_id", sid).order("id"));
      const idOf = new Map(all.filter(s => s.student_number).map(s => [norm(s.student_number), s.id]));
      const target = [...add.map(x => [x, idOf.get(norm(x.sn))]), ...upd.map(x => [x, x.match.id])].filter(([, id]) => id);
      let hasCt = new Set(), hasMd = new Set();
      if (upd.length) { try { hasCt = new Set((await pageAll(() => sb.from("student_contacts").select("student_id").eq("school_id", String(sid)).order("student_id"))).map(r => String(r.student_id))); } catch (_) {}
        try { hasMd = new Set((await pageAll(() => sb.from("student_medical").select("student_id").eq("school_id", String(sid)).order("student_id"))).map(r => String(r.student_id))); } catch (_) {} }
      const ct = target.filter(([x, id]) => (x.contacts.length || x.addr) && !hasCt.has(String(id))).map(([x, id]) => ({ student_id: String(id), school_id: String(sid), contacts: x.contacts, address: x.addr || null, updated_at: now() }));
      const md = target.filter(([x, id]) => x.med && !hasMd.has(String(id))).map(([x, id]) => ({ student_id: String(id), school_id: String(sid), allergies: x.med.allergies || null, conditions: x.med.conditions || null, medication: x.med.medication || null, dietary: x.med.dietary || null, emergency: x.med.en || x.med.ep ? [{ name: x.med.en, relation: "", phone: x.med.ep }] : [], updated_at: now() }));
      let contacts = 0, medical = 0;
      for (let i = 0; i < ct.length; i += 400) { msg.textContent = "Saving family contacts…"; const { error } = await sb.from("student_contacts").upsert(ct.slice(i, i + 400)); if (error) { warn.push("Family contacts weren’t all saved: " + error.message); break; } contacts += ct.slice(i, i + 400).length; }
      for (let i = 0; i < md.length; i += 400) { msg.textContent = "Saving health notes…"; const { error } = await sb.from("student_medical").upsert(md.slice(i, i + 400)); if (error) { warn.push("Health notes weren’t all saved: " + error.message); break; } medical += md.slice(i, i + 400).length; }
      try { await sb.rpc("parent_make_codes"); } catch (_) {}
      if (window.NestSync) NestSync.soon(sb, sid, X.notify);
      S = { step: "done", result: { added: add.length, classes: S.newClasses.length, updated, contacts, medical, warn } };
      if (X.onDone) await X.onDone(); render();
    } catch (err) { btn.disabled = false; msg.innerHTML = `<span style="color:var(--red);font-weight:700">Stopped: ${esc(err.message)}. Anything added before this point was kept; you can import the same file again and those students will show as already added.</span>`; }
  }

  window.NestImport = { open(opts) { X = opts; S = { step: "start" }; render(); } };
})();
