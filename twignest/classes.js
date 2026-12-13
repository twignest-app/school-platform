/* TwigNest classes and students */
(function () {
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const lines = v => v.split("\n").map(x => x.trim()).filter(Boolean);
  const keepSK = (old, g) => (old || []).includes("Staff child") && !(g || []).includes("Staff child") ? [...(g || []), "Staff child"] : g;   // the Students page marks staff children; keep that mark
  let ctx, setup, classes = [], teachers = [], links = [], students = [], openClass = null, bound = false, preview = null, mode = "twignest";
  /* mode "admissions": classes and children (add, move, allocate). mode "twignest": teachers; children are shown read-only. */
  const ADM = () => mode === "admissions";
  const synced = () => { if (ADM() && window.NestSync) NestSync.soon(ctx.sb, ctx.school.id, ctx.notify); };
  let RESERVED = new Set();   /* IDs handed out while drawing, so two rows never get the same one */
  function nextId() {
    const used = new Set([...students.map(s => norm(s.student_number)).filter(Boolean), ...RESERVED]);
    document.querySelectorAll(".st-n").forEach(i => { if (i.value.trim()) used.add(norm(i.value)); });
    const nums = [...used].filter(x => /^\d+$/.test(x)).map(Number);
    let n = nums.length ? Math.max(...nums) + 1 : Number(String((setup && setup.year) || new Date().getFullYear()).slice(0, 4) + "001");
    while (used.has(String(n))) n++;
    RESERVED.add(String(n)); return String(n);
  }
  function classOptions(sel) {
    return (setup.config.grades || []).map(g => { const cl = classes.filter(c => c.grade_id === g.id); return cl.length ? `<optgroup label="${esc(g.name)}">${cl.map(c => `<option value="${c.id}" ${c.id === sel ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</optgroup>` : ""; }).join("");
  }
  const norm = v => String(v ?? "").toLowerCase().replace(/[\s\-_.]/g, "");
  async function loadXLSX() {
    if (window.XLSX) return;
    await new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
      sc.onload = res; sc.onerror = () => rej(new Error("Couldn’t load the Excel reader. Check your internet connection and try again.")); document.head.appendChild(sc); });
  }
  function matchGrade(v) {
    const grades = setup.config.grades || [], n = norm(v); if (!n) return null;
    let g = grades.find(x => norm(x.name) === n); if (g) return g;
    if (/^\d+$/.test(n)) g = grades.find(x => norm(x.name) === "grade" + n || norm(x.name) === "year" + n); if (g) return g;
    return grades.find(x => norm(x.name).endsWith(n) && n.length >= 2) || null;
  }
  async function readFile(file) {
    await loadXLSX();
    const wb = XLSX.read(await file.arrayBuffer()), ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" });
    const hi = rows.findIndex(r => r.some(c => /name/i.test(String(c))));
    if (hi < 0) throw new Error("I couldn’t find a heading row with a “Name” column. Use the template, or add a heading row: First name, Last name, Student ID, Class, Grade, Groups.");
    const head = rows[hi].map(h => String(h).trim().toLowerCase()), find = re => head.findIndex(h => re.test(h));
    let nameI = find(/^(full ?name|student ?name|name)$/), firstI = find(/^first ?name$/), lastI = find(/^(last ?name|surname|family ?name)$/);
    if (nameI < 0 && firstI < 0) nameI = find(/name/);
    const arI = head.findIndex(h => /arabic|عربي|بالعربي|^الاسم/.test(h)), idI = find(/^(student ?id|student ?no\.?|student ?number|school ?(id|number|no\.?)|id|number|emis|esis|sims ?id|admission ?(no\.?|number))$/), classI = find(/^(class|section|homeroom|class ?name)$/), gradeI = find(/^(grade|year ?group|year|grade ?level)$/), groupsI = find(/^(groups?|tags?)$/);
    const setupGroups = setup.config.groups || [], flagCols = setupGroups.map(g => [g, head.findIndex(h => norm(h) === norm(g))]).filter(x => x[1] >= 0);
    if (classI < 0) throw new Error("I couldn’t find a “Class” column. Add a column called Class with names like 2A.");
    const out = [];
    rows.slice(hi + 1).forEach((r, i) => {
      const name = (nameI >= 0 ? String(r[nameI]) : [r[firstI], lastI >= 0 ? r[lastI] : ""].join(" ")).replace(/\s+/g, " ").trim();
      const first = firstI >= 0 ? String(r[firstI] ?? "").replace(/\s+/g, " ").trim() : "", last = lastI >= 0 ? String(r[lastI] ?? "").replace(/\s+/g, " ").trim() : "";
      const sn = idI >= 0 ? String(r[idI] ?? "").trim() || null : null;
      const cls = String(r[classI] ?? "").trim();
      if (!name && !cls) return;
      let groups = groupsI >= 0 ? String(r[groupsI]).split(/[,;\/]/).map(x => x.trim()).filter(Boolean) : [];
      flagCols.forEach(([g, ci]) => { const v = String(r[ci]).trim().toLowerCase(); if (v && !["no", "n", "0", "false", "-"].includes(v)) groups.push(g); });
      const known = [], unknown = [];
      groups.forEach(g => { const m = setupGroups.find(x => norm(x) === norm(g)); if (m) { if (!known.includes(m)) known.push(m); } else unknown.push(g); });
      const existing = classes.find(c => c.name.toLowerCase() === cls.toLowerCase());
      const grade = existing ? (setup.config.grades || []).find(g => g.id === existing.grade_id) : (gradeI >= 0 ? matchGrade(r[gradeI]) : null);
      let problem = "";
      if (!name) problem = "No name"; else if (!sn) problem = "No student number"; else if (!cls) problem = "No class"; else if (!grade) problem = gradeI >= 0 && String(r[gradeI]).trim() ? `Grade “${r[gradeI]}” isn’t in your setup` : "No grade for a new class";
      out.push({ row: hi + i + 2, name, first, last, sn, ar: arI >= 0 ? String(r[arI] ?? "").trim() || null : null, cls, grade, groups: known, unknown, existing, problem });
    });
    const ok = out.filter(x => !x.problem), seen = new Set();
    ok.forEach(x => { const k = x.cls.toLowerCase() + "|" + x.name.toLowerCase(); x.dupe = seen.has(k); seen.add(k);
      const ex = (x.sn && students.find(s => s.student_number && norm(s.student_number) === norm(x.sn))) || (x.existing && students.find(s => s.class_id === x.existing.id && s.full_name.toLowerCase() === x.name.toLowerCase())); x.match = ex || null; });
    const newClasses = [...new Map(ok.filter(x => !x.existing).map(x => [x.cls.toLowerCase(), x])).values()].map(x => ({ name: x.cls, grade: x.grade }));
    preview = { file: file.name, rows: out, newClasses, unknown: [...new Set(out.flatMap(x => x.unknown))] };
  }
  function previewCard() {
    const p = preview, ok = p.rows.filter(x => !x.problem && !x.dupe), bad = p.rows.filter(x => x.problem), dup = p.rows.filter(x => x.dupe);
    const add = ok.filter(x => !x.match).length, upd = ok.filter(x => x.match && (JSON.stringify(x.match.groups || []) !== JSON.stringify(keepSK(x.match.groups, x.groups)) || (x.sn && x.match.student_number !== x.sn) || (x.existing && x.match.class_id !== x.existing.id))).length, same = ok.length - add - upd;
    return `<div class="card"><h2>Check the list before importing</h2><p class="note">From <b>${esc(p.file)}</b></p>
      <div class="grid3" style="margin:12px 0">
        <div class="colcard" style="margin:0"><b style="font-size:24px;color:var(--plum)">${add}</b><div class="note">new students to add</div></div>
        <div class="colcard" style="margin:0"><b style="font-size:24px;color:var(--plum)">${p.newClasses.length}</b><div class="note">new classes to create${p.newClasses.length ? ": " + p.newClasses.map(c => esc(c.name) + " (" + esc(c.grade.name) + ")").join(", ") : ""}</div></div>
        <div class="colcard" style="margin:0"><b style="font-size:24px;color:var(--plum)">${upd + same}</b><div class="note">already in TwigNest${upd ? `, ${upd} with groups to update` : ""}</div></div>
      </div>
      ${bad.length ? `<div class="msg err">${bad.length} row${bad.length === 1 ? "" : "s"} can’t be imported and will be skipped:</div><div class="tablewrap"><table><tr><th>Row</th><th>Name</th><th>Class</th><th>Problem</th></tr>${bad.slice(0, 30).map(x => `<tr><td>${x.row}</td><td>${esc(x.name)}</td><td>${esc(x.cls)}</td><td>${esc(x.problem)}</td></tr>`).join("")}</table></div>` : ""}
      ${dup.length ? `<div class="msg info">${dup.length} name${dup.length === 1 ? " appears" : "s appear"} twice in the same class and will only be added once.</div>` : ""}
      ${p.unknown.length ? `<div class="msg info">These groups aren’t in your setup and will be ignored: ${p.unknown.map(esc).join(", ")}. Add them in School setup, step 6, if you need them.</div>` : ""}
      <h3>First rows</h3><div class="tablewrap"><table><tr><th>Name</th><th>Arabic name</th><th>Student ID</th><th>Class</th><th>Grade</th><th>Groups</th><th></th></tr>
      ${ok.slice(0, 15).map(x => `<tr><td>${esc(x.name)}</td><td dir="rtl">${esc(x.ar || "")}</td><td>${esc(x.sn || "")}</td><td>${esc(x.cls)}</td><td>${esc(x.grade.name)}</td><td>${x.groups.map(esc).join(", ")}</td><td class="note">${x.match ? "Already added" : "New"}</td></tr>`).join("")}</table></div>
      ${ok.length > 15 ? `<p class="note">…and ${ok.length - 15} more.</p>` : ""}
      <p class="note">Students already in TwigNest but not in this file are left as they are.</p>
      <div class="row" style="margin-top:12px"><button class="btn" data-cact="do-import" ${add + upd + p.newClasses.length ? "" : "disabled"}>Import ${add} student${add === 1 ? "" : "s"}</button><button class="btn ghost" data-cact="cancel-import">Cancel</button><span id="impMsg" class="note"></span></div></div>`;
  }

  async function load() {
    const sb = ctx.sb, sid = ctx.school.id;
    const s = await sb.from("school_setups").select("*").eq("school_id", sid).order("updated_at", { ascending: false }).limit(1);
    setup = s.data && s.data[0];
    if (!setup) return;
    const page = async build => { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await build().range(f, f + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; } return { data: out }; };
    const [c, t, st] = await Promise.all([
      sb.from("classes").select("*").eq("school_id", sid).eq("year", setup.year).order("name"),
      sb.from("profiles").select("id,full_name,email,role,active").eq("school_id", sid),
      page(() => sb.from("students").select("*").eq("school_id", sid).eq("archived", false).order("full_name").order("id"))
    ]);
    const err = c.error || t.error;
    if (err) throw err;
    const cids = (c.data || []).map(x => x.id), l = { data: [] };
    for (let k = 0; k < cids.length; k += 100) { const r = await sb.from("class_teachers").select("*").in("class_id", cids.slice(k, k + 100)); if (r.error) throw r.error; l.data.push(...(r.data || [])); }
    classes = c.data; teachers = t.data.filter(x => x.active); links = l.data; students = st.data;
  }

  function gradeName(id) { const g = (setup.config.grades || []).find(x => x.id === id); return g ? g.name : "Other"; }

  let addFor = null;
  function teacherName(id) { const t = teachers.find(x => x.id === id); return t ? (t.full_name || t.email) : "Former staff"; }
  function render() {
    const el = ctx.el; RESERVED = new Set();
    if (!setup) { el.innerHTML = `<div class="card"><h2>Classes and students</h2><p class="note">Finish the school setup first, so TwigNest knows your grades and student groups.</p></div>`; return; }
    const grades = setup.config.grades || [], subs = setup.config.subjects || [];
    const totalSt = students.length;
    let h = `<style>
      .cl-table{width:100%;border-collapse:collapse}.cl-table th{font-size:13px;text-align:left;color:var(--muted,#6B6480);font-weight:600;padding:6px 8px;border-bottom:1px solid var(--line,#E6E1EF)}
      .cl-table td{padding:10px 8px;border-bottom:1px solid var(--line,#E6E1EF);vertical-align:middle;font-size:15px}.cl-table tr:last-child td{border-bottom:0}
      .cl-name{font-weight:700;font-size:16px}.cl-panel{background:var(--bg,#F7F5FB);border-radius:14px;padding:16px;margin:4px 0 8px}
      .cl-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.cl-head h2{margin:0}
      .cl-chip{display:inline-block;font-size:13px;background:var(--bg,#F3EEF8);border-radius:99px;padding:3px 10px;margin:2px 4px 2px 0}
      .cl-sec{margin:14px 0 6px;font-weight:700}
      .tablewrap{overflow-x:auto}.colcard{background:var(--bg,#F7F5FB);border-radius:14px;padding:12px 14px}.st-table input,.st-table select{width:100%;box-sizing:border-box}.st-table select.st-c{min-width:150px}.st-table input[type=checkbox]{width:auto;min-width:0;margin:0 4px 0 0;padding:0;flex:none}.st-table .st-g label{display:inline-flex!important;width:auto!important;align-items:center;gap:2px;margin:0 10px 0 0!important;padding:0!important;font-size:14px;white-space:nowrap}
      .st-table th{font-size:13px;padding:4px 6px;color:var(--muted,#6B6480)}.st-table td{padding:3px 4px}
      .msg.err{background:#F8E4E1;color:#B4473A;border-radius:12px;padding:10px 14px}.msg.info{background:#E4ECF8;color:#2F4F8F;border-radius:12px;padding:10px 14px}
    </style>
    <div class="card"><div class="cl-head"><div><h2>${ADM() ? "Classes and allocation" : "Classes and teachers"}</h2><p class="note" style="margin:4px 0 0">${esc(setup.year)} · ${classes.length} class${classes.length === 1 ? "" : "es"} · ${totalSt} student${totalSt === 1 ? "" : "s"}</p></div></div>
      ${ADM() ? `<p class="note">Name your classes for the year and place every child. Use <b>Manage</b> on a class to add, edit or move its students. Every change is sent to Nestlings, TwigNest and the ThinkNest platforms.</p>`
        : `<p class="note">Use <b>Manage</b> on a class to choose its teachers. Classes and children are added and moved in <a href="/admissions.html#classes"><b>Admissions → Classes and allocation</b></a>.</p>`}
      ${ADM() ? `<details style="margin-top:10px" ${preview ? "open" : ""}><summary style="cursor:pointer;font-weight:700">Import a whole-school student list from Excel</summary>
        <p class="note">Upload an Excel or CSV file with the columns <b>Name</b>, <b>Arabic name</b>, <b>Student ID</b>, <b>Class</b>, <b>Grade</b> and <b>Groups</b>. TwigNest creates any missing classes and shows you a preview before anything is saved.</p>
        <div class="row"><label class="btn" style="display:inline-block;margin:0;font-size:16px;cursor:pointer">Upload a list<input type="file" id="listFile" accept=".xlsx,.xls,.csv" hidden></label><button class="btn ghost" data-cact="template">Download the template</button></div><div id="upMsg"></div>
      </details>` : ""}</div>`;
    if (preview) h += previewCard();
    const loose = students.filter(s => !classes.some(c => c.id === s.class_id));
    if (ADM() && loose.length) h += `<div class="card"><h2>Not in a class yet (${loose.length})</h2><p class="note">These children aren’t in a ${esc(setup.year)} class. Choose a class for each one, then save.</p>
      <div class="tablewrap"><table class="cl-table"><tr><th>Child</th><th>Student ID</th><th>Class</th></tr>${loose.map(s => `<tr><td><b>${esc(s.full_name)}</b></td><td>${esc(s.student_number || "")}</td><td><select class="plc" data-st="${s.id}"><option value="">Choose…</option>${classOptions(null)}</select></td></tr>`).join("")}</table></div>
      <div class="row" style="margin-top:10px"><button class="btn" data-cact="place">Save places</button><span id="plMsg" class="note"></span></div></div>`;
    grades.forEach(g => {
      const list = classes.filter(c => c.grade_id === g.id), n = students.filter(s => list.some(c => c.id === s.class_id)).length;
      h += `<div class="card"><div class="cl-head"><div><h2>${esc(g.name)}</h2><p class="note" style="margin:2px 0 0">${list.length} class${list.length === 1 ? "" : "es"} · ${n} student${n === 1 ? "" : "s"}</p></div>
        ${ADM() ? `<button class="btn ghost small" data-cact="add-open" data-id="${g.id}">+ Add a class</button>` : ""}</div>`;
      if (addFor === g.id) h += `<div class="cl-panel"><div class="row"><input id="newClass-${g.id}" type="text" placeholder="Class name, for example ${esc(g.name.replace(/^grade\s*/i, ""))}A" aria-label="Class name" style="max-width:260px"><button class="btn" data-cact="add-class" data-id="${g.id}">Add class</button><button class="btn ghost" data-cact="add-open" data-id="${g.id}">Cancel</button></div><div id="cMsg-${g.id}"></div></div>`;
      if (!list.length) { h += `<p class="note" style="margin:12px 0 0">No classes in ${esc(g.name)} yet.${ADM() ? "" : ` Classes are added in <a href="/admissions.html#classes">Admissions</a>.`}</p></div>`; return; }
      h += `<div class="tablewrap" style="margin-top:10px"><table class="cl-table"><tr><th>Class</th><th>Class teachers</th><th>Specialist teachers</th><th>Students</th><th></th></tr>`;
      list.forEach(c => {
        const tIds = links.filter(l => l.class_id === c.id && !l.subject_id).map(l => l.teacher_id), spec = links.filter(l => l.class_id === c.id && l.subject_id), cn = students.filter(s => s.class_id === c.id).length, open = openClass === c.id;
        h += `<tr><td class="cl-name">${esc(c.name)}</td><td>${tIds.length ? tIds.map(id => esc(teacherName(id))).join(", ") : `<span class="note">None yet</span>`}</td>
          <td>${spec.length ? spec.length + " teacher" + (spec.length === 1 ? "" : "s") : `<span class="note">None</span>`}</td><td>${cn}</td>
          <td style="text-align:right"><button class="btn ${open ? "" : "ghost "}small" data-cact="students" data-id="${c.id}">${open ? "Close" : "Manage"}</button></td></tr>`;
        if (open) h += `<tr><td colspan="5"><div class="cl-panel">${ADM() ? "" : `
          <div class="cl-sec">Class teachers <span class="note" style="font-weight:400">(teach all subjects)</span></div>
          ${teachers.length ? teachers.map(t => `<label class="check" style="margin:4px 0"><input type="checkbox" data-teach="${c.id}|${t.id}" ${tIds.includes(t.id) ? "checked" : ""}> ${esc(t.full_name || t.email)}</label>`).join("") : `<p class="note">No approved staff yet.</p>`}
          <div class="cl-sec">Specialist teachers <span class="note" style="font-weight:400">(one subject)</span></div>
          ${spec.map(l => { const sb = subs.find(x => x.id === l.subject_id); return `<span class="cl-chip">${esc(teacherName(l.teacher_id))} · <b>${esc(sb ? sb.name : "Removed subject")}</b> <button class="mini" data-cact="del-spec" data-id="${c.id}|${l.teacher_id}|${l.subject_id}" aria-label="Remove">×</button></span>`; }).join("") || `<p class="note" style="margin:0">None yet.</p>`}
          ${teachers.length && subs.length ? `<div class="row" style="margin-top:8px"><select id="spT-${c.id}" aria-label="Teacher" style="width:auto;padding:6px 8px">${teachers.map(t => `<option value="${t.id}">${esc(t.full_name || t.email)}</option>`).join("")}</select><select id="spS-${c.id}" aria-label="Subject" style="width:auto;padding:6px 8px">${subs.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("")}</select><button class="btn ghost small" data-cact="add-spec" data-id="${c.id}">Add</button></div>` : ""}
`}
          <div class="cl-sec">Students</div>${ADM() ? studentEditor(c) : studentList(c)}
          ${ADM() ? `<div class="row" style="margin-top:14px;justify-content:flex-end"><button class="btn ghost small" data-cact="del-class" data-id="${c.id}">Remove this class</button></div>` : ""}
        </div></td></tr>`;
      });
      h += `</table></div></div>`;
    });
    const other = classes.filter(c => !grades.some(g => g.id === c.grade_id));
    if (other.length) h += `<div class="card"><h2>Other classes</h2><p class="note">These classes belong to a grade that’s no longer in your setup: ${other.map(c => esc(c.name)).join(", ")}.</p></div>`;
    el.innerHTML = h;
  }

  function stRow(cid, st, groups) {
    st = st || {}; const parts = String(st.full_name || "").trim().split(/\s+/);
    const first = st.first_name || (st.id ? parts[0] || "" : ""), last = st.first_name ? (st.last_name || "") : (st.id ? parts.slice(1).join(" ") : "");
    return `<tr data-st="${esc(st.id || "")}">
      <td><input class="st-n" value="${esc(st.id ? st.student_number || nextId() : nextId())}" placeholder="e.g. 20145" aria-label="Student ID" style="width:100%"></td>
      <td><input class="st-f" value="${esc(first)}" aria-label="First name" style="width:100%"></td>
      <td><input class="st-l" value="${esc(last)}" aria-label="Last name" style="width:100%"></td>
      <td><input class="st-a" dir="rtl" value="${esc(st.arabic_name || "")}" aria-label="Arabic name" style="width:100%"></td>
      <td><select class="st-c" aria-label="Class">${classOptions(st.class_id || cid)}</select></td>
      <td class="st-g" style="white-space:nowrap">${groups.map(g => `<label style="display:inline-flex;gap:3px;align-items:center;margin-right:8px;font-weight:600"><input type="checkbox" value="${esc(g)}" ${(st.groups || []).includes(g) ? "checked" : ""}>${esc(g)}</label>`).join("")}</td>
      <td style="text-align:right"><button type="button" class="btn ghost small" data-cact="st-del" data-id="${esc(cid)}" title="Remove this student" aria-label="Remove this student">✕</button></td></tr>`;
  }
  function studentList(c) {
    const list = students.filter(s => s.class_id === c.id);
    return `<p class="note" style="margin-top:0">Children are added and moved in <a href="/admissions.html#classes">Admissions → Classes and allocation</a>.</p>
      ${list.length ? `<div>${list.map(s => `<span class="cl-chip">${esc(s.full_name)}${s.student_number ? ` <span class="note">· ${esc(s.student_number)}</span>` : ""}</span>`).join("")}</div>` : `<p class="note">No students in this class yet.</p>`}`;
  }
  function studentEditor(c) {
    const list = students.filter(s => s.class_id === c.id), groups = setup.config.groups || [];
    return `<div><p class="note" style="margin-top:0">Every student needs a <b>student ID</b>, a <b>first name</b> and a <b>last name</b>. New students, and students who don’t have one yet, get the next student ID automatically (you can change it), then press <b>Save students</b>. To move a child, choose another class for them. The Arabic name and groups are optional.</p>
      <div style="overflow-x:auto"><table class="st-table" id="stT-${c.id}"><thead><tr><th style="text-align:left;width:14%">Student ID</th><th style="text-align:left;width:20%">First name</th><th style="text-align:left;width:20%">Last name</th><th style="text-align:left;width:16%">Arabic name</th><th style="text-align:left;width:16%">Class</th><th style="text-align:left">Groups</th><th></th></tr></thead>
        <tbody>${list.map(st => stRow(c.id, st, groups)).join("")}${list.length ? "" : stRow(c.id, null, groups)}</tbody></table></div>
      <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button type="button" class="btn ghost" data-cact="st-add" data-id="${c.id}">+ Add student</button><button class="btn" data-cact="save-students" data-id="${c.id}">Save students</button><span id="stMsg-${c.id}" class="note"></span></div>
      <p class="note">Removing a student (✕) archives them when you save. Their data is kept, not deleted.</p></div>`;
  }

  async function act(a, id, btn) {
    const sb = ctx.sb;
    if (a === "add-open") { addFor = addFor === id ? null : id; render(); const i = document.getElementById("newClass-" + id); if (i) i.focus(); return; }
    if (a === "add-class") {
      const name = document.getElementById("newClass-" + id).value.trim(), grade = id, m = document.getElementById("cMsg-" + id);
      if (!name) { m.innerHTML = `<div class="msg err">Type a class name first.</div>`; return; }
      const { error } = await sb.from("classes").insert({ school_id: ctx.school.id, year: setup.year, grade_id: grade, name });
      if (error) { m.innerHTML = `<div class="msg err">${esc(/duplicate/i.test(error.message) ? "A class with this name already exists." : error.message)}</div>`; return; }
      addFor = null;
    }
    if (a === "del-class") {
      const n = students.filter(s => s.class_id === id).length;
      if (!confirm(n ? `Remove this class? Its ${n} students will be archived, and their data kept.` : "Remove this class?")) return;
      if (n) { const { error: saveErr } = await sb.from("students").update({ archived: true }).eq("class_id", id); if (saveErr) return alert("This wasn’t saved: " + saveErr.message); }
      const { error } = await sb.from("classes").delete().eq("id", id); if (error) return alert(error.message);
    }
    if (a === "template") {
      await loadXLSX();
      const g = (setup.config.grades || []), ex = g.find(x => /2/.test(x.name)) || g[0] || { name: "Grade 2" }, grp = setup.config.groups || [];
      const ws = XLSX.utils.aoa_to_sheet([["First name", "Last name", "Arabic name", "Student ID", "Class", "Grade", "Groups"], ["Layla", "Hassan", "ليلى حسن", "20145", "2A", ex.name, grp[2] || "EAL"], ["Omar", "Khalid", "عمر خالد", "20146", "2A", ex.name, ""], ["Yusuf", "Rahman", "يوسف رحمن", "20147", "2A", ex.name, [grp[0], grp[3]].filter(Boolean).join(", ")]]);
      ws["!cols"] = [{ wch: 16 }, { wch: 18 }, { wch: 24 }, { wch: 12 }, { wch: 10 }, { wch: 12 }, { wch: 24 }];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Students"); XLSX.writeFile(wb, "TwigNest student list template.xlsx"); return;
    }
    if (a === "cancel-import") { preview = null; return render(); }
    if (a === "do-import") {
      const msg = document.getElementById("impMsg"), p = preview; msg.textContent = "Importing…";
      if (p.newClasses.length) { const { error } = await sb.from("classes").insert(p.newClasses.map(c => ({ school_id: ctx.school.id, year: setup.year, grade_id: c.grade.id, name: c.name }))); if (error) { msg.textContent = error.message; return; } }
      await load();
      const ok = p.rows.filter(x => !x.problem && !x.dupe), cid = n => classes.find(c => c.name.toLowerCase() === n.toLowerCase()).id;
      const ins = ok.filter(x => !x.match).map(x => ({ school_id: ctx.school.id, class_id: cid(x.cls), full_name: x.name, first_name: x.first || null, last_name: x.first ? (x.last || null) : null, groups: x.groups, student_number: x.sn, arabic_name: x.ar }));
      for (let i = 0; i < ins.length; i += 400) { const { error } = await sb.from("students").insert(ins.slice(i, i + 400)); if (error) { msg.textContent = error.message; return; } msg.textContent = `Importing… ${Math.min(i + 400, ins.length)} of ${ins.length}`; }
      for (const x of ok.filter(x => x.match)) { const ch = { groups: keepSK(x.match.groups, x.groups), class_id: cid(x.cls) }; if (x.sn) ch.student_number = x.sn; if (x.first) { ch.first_name = x.first; ch.last_name = x.last || null; } if (x.ar) ch.arabic_name = x.ar; { const { error: saveErr } = await sb.from("students").update(ch).eq("id", x.match.id); if (saveErr) return alert("This wasn’t saved: " + saveErr.message); } }
      preview = null; await load(); render();
      ctx.el.insertAdjacentHTML("afterbegin", `<div class="msg ok" style="margin-bottom:12px">Imported ${ins.length} student${ins.length === 1 ? "" : "s"}.</div>`); synced(); return;
    }
    if (a === "add-spec") {
      const t = document.getElementById("spT-" + id).value, s = document.getElementById("spS-" + id).value;
      if (links.some(l => l.class_id === id && l.teacher_id === t && l.subject_id === s)) return;
      const { error } = await sb.from("class_teachers").insert({ class_id: id, teacher_id: t, subject_id: s }); if (error) return alert(error.message);
    }
    if (a === "del-spec") { const [cid, tid, sid] = id.split("|"); const { error } = await sb.from("class_teachers").delete().eq("class_id", cid).eq("teacher_id", tid).eq("subject_id", sid); if (error) return alert(error.message); }
    if (a === "students") { openClass = openClass === id ? null : id; return render(); }
    if (a === "st-add") { const tb = document.querySelector(`#stT-${id} tbody`); tb.insertAdjacentHTML("beforeend", stRow(id, null, setup.config.groups || [])); const r = tb.lastElementChild.querySelector(".st-n"); if (r) r.focus(); return; }
    if (a === "st-del") { const tr = btn.closest("tr"); if (tr) tr.remove(); return; }
    if (a === "save-students") {
      const msg = document.getElementById("stMsg-" + id);
      const rows = [...document.querySelectorAll(`#stT-${id} tbody tr`)].map(tr => {
        const v = c => (tr.querySelector(c).value || "").replace(/\s+/g, " ").trim();
        return { sid: tr.dataset.st || null, student_number: v(".st-n") || null, first_name: v(".st-f"), last_name: v(".st-l") || null, arabic_name: v(".st-a") || null, class_id: tr.querySelector(".st-c") ? tr.querySelector(".st-c").value : id,
          groups: [...tr.querySelectorAll(".st-g input:checked")].map(x => x.value) };
      }).filter(r => r.student_number || r.first_name || r.last_name || r.arabic_name);
      rows.forEach(r => { r.full_name = [r.first_name, r.last_name].filter(Boolean).join(" "); });
      const bad = rows.filter(r => !r.student_number || !r.first_name || !r.last_name);
      if (bad.length) { msg.textContent = `Every student needs a student ID, first name and last name. Check: ${bad.map(r => r.full_name || r.student_number || "a new row").join(", ")}`; return; }
      const nums = rows.map(r => norm(r.student_number)), dupe = nums.find((n, k) => nums.indexOf(n) !== k);
      if (dupe) { msg.textContent = `Two students have the same student ID (${rows.find(r => norm(r.student_number) === dupe).student_number}). Each ID must be different.`; return; }
      const clash = rows.find(r => students.some(s => s.class_id !== id && s.student_number && norm(s.student_number) === norm(r.student_number)));
      if (clash) { const o = students.find(s => s.class_id !== id && norm(s.student_number) === norm(clash.student_number)); msg.textContent = `Student ID ${clash.student_number} already belongs to ${o.full_name} in another class.`; return; }
      const current = students.filter(s => s.class_id === id), keep = new Set();
      const inserts = [], updates = [];
      rows.forEach(r => { const ex = (r.sid && current.find(s => String(s.id) === r.sid)) || current.find(s => !keep.has(s.id) && s.student_number && norm(s.student_number) === norm(r.student_number));
        if (ex) { keep.add(ex.id);
          if (JSON.stringify(ex.groups || []) !== JSON.stringify(keepSK(ex.groups, r.groups)) || (ex.first_name || "") !== r.first_name || (ex.last_name || null) !== r.last_name || ex.full_name !== r.full_name
              || (ex.student_number || null) !== r.student_number || (ex.arabic_name || null) !== r.arabic_name || ex.class_id !== r.class_id)
            updates.push({ id: ex.id, full_name: r.full_name, first_name: r.first_name, last_name: r.last_name, groups: keepSK(ex.groups, r.groups), student_number: r.student_number, arabic_name: r.arabic_name, class_id: r.class_id }); }
        else inserts.push({ school_id: ctx.school.id, class_id: r.class_id || id, full_name: r.full_name, first_name: r.first_name, last_name: r.last_name, groups: r.groups, student_number: r.student_number, arabic_name: r.arabic_name }); });
      const archive = current.filter(s => !keep.has(s.id)).map(s => s.id);
      if (archive.length && !confirm(`${archive.length} student${archive.length === 1 ? " was" : "s were"} removed from this class and will be archived. Continue?`)) return;
      msg.textContent = "Saving…";
      if (inserts.length) { const { error } = await sb.from("students").insert(inserts); if (error) { msg.textContent = error.message; return; } }
      for (const u of updates) { const { error } = await sb.from("students").update({ full_name: u.full_name, first_name: u.first_name, last_name: u.last_name, groups: u.groups, student_number: u.student_number, arabic_name: u.arabic_name, class_id: u.class_id }).eq("id", u.id); if (error) { msg.textContent = error.message; return; } }
      if (archive.length) { const { error } = await sb.from("students").update({ archived: true }).in("id", archive); if (error) { msg.textContent = error.message; return; } }
      openClass = null; synced();
    }
    if (a === "place") {
      const ch = [...document.querySelectorAll("select.plc")].filter(x => x.value), msg = document.getElementById("plMsg");
      if (!ch.length) { msg.textContent = "Choose a class for at least one child."; return; }
      msg.textContent = "Saving…";
      for (const x of ch) { const { error } = await sb.from("students").update({ class_id: x.value }).eq("id", x.dataset.st); if (error) { msg.textContent = error.message; return; } }
      synced();
    }
    await load(); render();
  }

  async function onClick(e) {
    const b = e.target.closest("[data-cact]"); if (!b || !ctx.el.contains(b)) return;
    b.disabled = true; try { await act(b.dataset.cact, b.dataset.id, b); } catch (err) { alert(err.message || err); } finally { b.disabled = false; }
  }
  async function onChange(e) {
    const t = e.target;
    if (t.id === "listFile" && ctx.el.contains(t)) {
      const f = t.files[0]; if (!f) return; const m = document.getElementById("upMsg"); m.innerHTML = `<p class="note">Reading ${esc(f.name)}…</p>`;
      try { await readFile(f); render(); } catch (err) { m.innerHTML = `<div class="msg err">${esc(err.message || err)}</div>`; } t.value = ""; return;
    }
    if (!t.dataset.teach || !ctx.el.contains(t)) return;
    const [cid, tid] = t.dataset.teach.split("|");
    const q = t.checked ? ctx.sb.from("class_teachers").insert({ class_id: cid, teacher_id: tid }) : ctx.sb.from("class_teachers").delete().eq("class_id", cid).eq("teacher_id", tid).is("subject_id", null);
    const { error } = await q; if (error) { alert(error.message); t.checked = !t.checked; return; }
    await load();
  }

  window.TNClasses = {
    async open(context) {
      ctx = context; mode = context.mode || "twignest"; openClass = null; ctx.el.innerHTML = `<div class="card"><p class="note">Loading classes…</p></div>`;
      if (!bound) { document.addEventListener("click", onClick); document.addEventListener("change", onChange); bound = true; }
      try { await load(); render(); } catch (err) { ctx.el.innerHTML = `<div class="card"><div class="msg err">${esc(err.message || err)}</div></div>`; }
    },
    async myClasses(context) {
      ctx = context; const sb = ctx.sb, el = ctx.el;
      const { data: l } = await sb.from("class_teachers").select("class_id").eq("teacher_id", ctx.profile.id);
      const ids = (l || []).map(x => x.class_id);
      if (!ids.length) { el.innerHTML += `<div class="card"><h2>My classes</h2><p class="note">You haven’t been added to a class yet. Your school lead adds you to your classes.</p></div>`; return; }
      const { data: cls } = await sb.from("classes").select("*").in("id", ids).order("name");
      const { data: st } = await sb.from("students").select("id,class_id").in("class_id", ids).eq("archived", false);
      el.innerHTML += `<div class="card"><h2>My classes</h2><div class="grid2" style="margin-top:10px">${(cls || []).map(c => { const n = (st || []).filter(s => s.class_id === c.id).length;
        return `<div class="colcard" style="margin:0"><h3 style="margin:0">${esc(c.name)}</h3><p class="note" style="margin:4px 0 0">${n} student${n === 1 ? "" : "s"}. The class sheet is coming next.</p></div>`; }).join("")}</div></div>`;
    }
  };
})();
