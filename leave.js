/* ===== Nestopia · Staff leave and cover =====
   Staff ask for leave or report sick. School leaders approve it. Approved leave lists the classes that need cover
   each day; a leader picks who covers, the absent teacher leaves cover work, and the cover teacher is told.
   Only the person and school leaders see the reason for leave. */
const PLATFORM = "Nestopia";
const sb = supabase.createClient("https://gvhzbxpgebgjnegdiijp.supabase.co", "sb_publishable_aEQ4MVt00kNu8PaVtrNnqQ_9guhxPYM");
const app = document.getElementById("app"), who = document.getElementById("who"), dlg = document.getElementById("dlg");
const esc = t => String(t ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const toast = m => { const t = document.getElementById("toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 2800); };
const fmtD = d => d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "";
const today = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
const addD = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
const KINDS = { sick: "Sick", annual: "Annual leave", personal: "Personal", appointment: "Appointment", training: "Training or course", compassionate: "Compassionate", other: "Other" };
const PART = { full: "Full day", am: "Morning only", pm: "Afternoon only" };
const ST = { pending: ["Waiting for approval", "part"], approved: ["Approved", "ok"], declined: ["Declined", "warn"], cancelled: ["Cancelled", "none"] };

let me, school, C = {}, lead = false, classes = [], staff = [], ui = { tab: "mine", day: null };
const nameOf = id => (staff.find(s => s.id === id) || {}).full_name || "a colleague";
const clsName = id => (classes.find(c => String(c.id) === String(id)) || {}).name || "";
/* the school's periods, or the same defaults as the Timetable page */
const TTP = () => { const P = (C.timetable || {}).periods; if (P && P.length) return P; const D = (id, name, start, end, brk) => ({ id, name, start, end, brk: !!brk });
  return [D("p1", "Period 1", "07:45", "08:30"), D("p2", "Period 2", "08:30", "09:15"), D("b1", "Break", "09:15", "09:35", 1), D("p3", "Period 3", "09:35", "10:20"), D("p4", "Period 4", "10:20", "11:05"), D("b2", "Lunch", "11:05", "11:35", 1), D("p5", "Period 5", "11:35", "12:20"), D("p6", "Period 6", "12:20", "13:05"), D("p7", "Period 7", "13:05", "13:50")]; };
const lessonWhen = c => { const p = TTP().find(x => x.id === c.period_id); return p ? p.name + (p.start ? " · " + p.start + (p.end ? "–" + p.end : "") : "") : c.period || ""; };
const lessonOrd = c => { const i = TTP().findIndex(x => x.id === c.period_id); return (c.day || "") + String(i < 0 ? 99 : i).padStart(2, "0"); };
const subjName = id => id ? ((C.subjects || []).find(s => String(s.id) === String(id)) || {}).name || "" : "";
// school days (Monday to Friday) in a range, halved for half days
const days = l => { let n = 0; for (let d = l.from_date; d <= l.to_date; d = addD(d, 1)) { const w = new Date(d + "T12:00:00").getDay(); if (w >= 1 && w <= 5) n++; } return l.part === "full" ? n : n / 2; };
const mail = body => sb.functions.invoke("nestopia-mail", { body: Object.assign({ action: "leave" }, body) }).catch(() => {});
function fail(t){ app.innerHTML = `<div class="card"><div class="msg">${esc(t)}</div></div>`; }
const yearStart = () => { const t = today(), y = +t.slice(0, 4); return (+t.slice(5, 7) >= 8 ? y : y - 1) + "-08-01"; };

async function start(){
  const { data: { session } } = await sb.auth.getSession(); if (!session) { location.href = "./"; return; }
  const { data: p } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
  if (!p || !p.school_id) return fail("Your account isn’t linked to a school yet.");
  me = p; who.innerHTML = `<span>${esc(p.full_name || p.email)}</span><a class="btn ghost small" href="./">← ${esc(PLATFORM)}</a>`;
  const { data: s } = await sb.from("schools").select("*").eq("id", p.school_id).single(); school = s;
  if (!school || school.status !== "active" || !p.active) return fail("Your school or account isn’t active yet.");
  if (window.hubInit) hubInit("leave");
  lead = window.NestAccess ? ((await NestAccess.mine(sb))["cover"] === "E") : ["school_lead", "coordinator", "admin"].includes(p.role);   // Edit on cover in the access grid
  const set = await sb.from("school_setups").select("year,config").eq("school_id", school.id).order("updated_at", { ascending: false }).limit(1);
  if (set.data && set.data[0]) C = set.data[0].config || {};
  classes = ((await sb.from("classes").select("id,name,grade_id").eq("school_id", school.id)).data || []).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
  staff = ((await sb.from("profiles").select("id,full_name,role,active,job").eq("school_id", school.id)).data || []).filter(x => x.active !== false).sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  ui.day = today();
  const h = location.hash.slice(1); if (["mine", "requests", "cover", "away", "record"].includes(h)) ui.tab = h;
  draw();
}
async function draw(){
  if (!lead && ["requests", "cover", "record"].includes(ui.tab)) ui.tab = "mine";
  let pend = 0; if (lead) { const r = await sb.from("staff_leave").select("id", { count: "exact", head: true }).eq("school_id", String(school.id)).eq("status", "pending"); pend = r.count || 0; }
  app.innerHTML = `<div class="phead"><div><h1 class="ptitle">Leave and cover</h1><p class="note" style="margin:0">Ask for leave, report sick, and see who is covering which class.</p></div>
      <div class="row"><button class="btn ghost" id="sick">Report sick today</button><button class="btn" id="ask">+ Ask for leave</button></div></div>
    <div class="tabs" role="tablist">${[["mine", "My leave and cover"], lead && ["requests", `Requests (${pend})`], lead && ["cover", "Arrange cover"], ["away", "Who’s away"], lead && ["record", "Leave record"]].filter(Boolean)
      .map(([k, l]) => `<button class="tab" data-t="${k}" aria-selected="${ui.tab === k}">${l}</button>`).join("")}</div><div id="pane"><p class="note">Loading…</p></div>`;
  app.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { ui.tab = b.dataset.t; history.replaceState(null, "", "#" + ui.tab); draw(); });
  document.getElementById("ask").onclick = () => askDialog(false);
  document.getElementById("sick").onclick = () => askDialog(true);
  try { await ({ mine, requests, cover, away, record })[ui.tab](); } catch (e) { document.getElementById("pane").innerHTML = `<div class="msg">${esc(e.message || e)}</div>`; }
}
const pill = st => `<span class="cnt ${ST[st][1]}">${ST[st][0]}</span>`;
const when = l => `${fmtD(l.from_date)}${l.to_date !== l.from_date ? " to " + fmtD(l.to_date) : ""}${l.part !== "full" ? " · " + PART[l.part].toLowerCase() : ""}`;

// ---------- my leave, my cover duties, cover for my classes ----------
async function mine(){
  const p = document.getElementById("pane"), t = today();
  const [lv, duty, mineAway] = await Promise.all([
    sb.from("staff_leave").select("*").eq("staff_id", me.id).gte("to_date", yearStart()).order("from_date", { ascending: false }),
    sb.from("staff_cover").select("*").eq("cover_id", me.id).gte("day", t).order("day"),
    sb.from("staff_cover").select("*").eq("absent_id", me.id).gte("day", t).order("day")]);
  if (lv.error) throw lv.error;
  const L = lv.data || [], taken = L.filter(x => x.status === "approved").reduce((a, x) => a + days(x), 0);
  p.innerHTML = `${(duty.data || []).length ? `<div class="card"><h2>Cover you are doing</h2><p class="note" style="margin-top:0">The plan and any attachments from the teacher who is away. Tap an attachment to open it.</p>${(duty.data || []).sort((a, b) => lessonOrd(a).localeCompare(lessonOrd(b))).map(c => `<div class="cv"><b>${esc(fmtD(c.day))}</b><div><b>${esc(clsName(c.class_id))}</b>${c.subject_id ? " · " + esc(subjName(c.subject_id)) : ""} · ${esc(lessonWhen(c))}<br><span class="note">For ${esc(nameOf(c.absent_id))}</span>${c.work ? `<p style="margin:6px 0 0;white-space:pre-line">${esc(c.work)}</p>` : (c.files || []).length ? "" : '<p class="note" style="margin:6px 0 0">No cover work added yet.</p>'}${attHtml(c)}</div><div></div></div>`).join("")}</div>` : ""}
    ${(mineAway.data || []).length ? `<div class="card"><h2>Cover work for your classes while you’re away</h2><p class="note" style="margin-top:0">Add what the class should do, so whoever covers knows the plan.</p>${(mineAway.data || []).sort((a, b) => lessonOrd(a).localeCompare(lessonOrd(b))).map(c => `<div class="cv"><b>${esc(fmtD(c.day))}</b><div><b>${esc(clsName(c.class_id))}</b>${c.subject_id ? " · " + esc(subjName(c.subject_id)) : ""} · ${esc(lessonWhen(c))}<br><span class="note">${c.cover_id ? "Covered by " + esc(nameOf(c.cover_id)) : "Cover not arranged yet"}</span>${c.work ? `<p style="margin:6px 0 0;white-space:pre-line">${esc(c.work)}</p>` : ""}${attHtml(c)}</div><div><button class="btn ghost small" data-work="${c.id}">${c.work || (c.files || []).length ? "Edit" : "Add"} cover work</button></div></div>`).join("")}</div>` : ""}
    <div class="card"><h2>My leave this school year</h2><p class="note" style="margin-top:0">${taken} school day${taken === 1 ? "" : "s"} of approved leave since August.</p>
      ${L.length ? L.map(l => `<div class="lv"><div class="grow"><b>${esc(KINDS[l.kind])}</b> · ${esc(when(l))}<small>${l.reason ? esc(l.reason) : ""}${l.note ? ` · Note from ${esc(nameOf(l.decided_by))}: ${esc(l.note)}` : ""}</small>${byNote(l, true)}</div>${pill(l.status)}
        ${["pending", "approved"].includes(l.status) && l.to_date >= t ? `<button class="btn ghost small" data-cancel="${l.id}">Cancel</button>` : ""}</div>`).join("") : '<p class="note">No leave yet.</p>'}</div>`;
  const all = [...(mineAway.data || [])];
  p.querySelectorAll("[data-work]").forEach(b => b.onclick = () => workDialog(all.find(c => c.id === b.dataset.work)));
  wireAtt(p);
  p.querySelectorAll("[data-cancel]").forEach(b => b.onclick = async () => { if (!confirm("Cancel this leave?")) return;
    const { error } = await sb.rpc("leave_decide", { p_leave: b.dataset.cancel, p_action: "cancel" }); if (error) return alert(error.message); toast("Cancelled."); draw(); });
}
/* ---------- cover work: text, files, a voice note, a video and links ---------- */
const ATT = { file: ["📎", "file"], voice: ["🎙️", "voice note"], video: ["🎬", "video"], link: ["🔗", "link"] };
const attHtml = c => (c.files || []).length ? `<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:6px">${c.files.map(f => f.kind === "link" ? `<a class="mini" href="${esc(f.url)}" target="_blank" rel="noopener">${ATT.link[0]} ${esc(f.name || f.url)}</a>` : `<button type="button" class="mini" data-att="${esc(f.path)}">${ATT[f.kind][0]} ${esc(f.name)}</button>`).join("")}</div>` : "";
const wireAtt = root => root.querySelectorAll("[data-att]").forEach(b => b.onclick = async () => { const { data, error } = await sb.storage.from("cover-work").createSignedUrl(b.dataset.att, 3600); if (error || !data) return alert("This file couldn’t be opened."); window.open(data.signedUrl, "_blank"); });
function workDialog(c){
  let files = (c.files || []).slice(), rec = null, chunks = [], voiceBlob = null;
  const listHtml = () => files.length ? files.map((f, i) => `<span class="mini" style="display:inline-flex;gap:6px;align-items:center">${ATT[f.kind][0]} ${esc(f.name || f.url)}${f.blob ? ' <i class="note">(new)</i>' : ""}<button type="button" data-rmf="${i}" aria-label="Remove" style="border:0;background:none;cursor:pointer">✕</button></span>`).join(" ") : '<span class="note">Nothing attached yet.</span>';
  dlg.innerHTML = `<form class="dlg" method="dialog" id="wf"><h2>Cover work</h2><p class="note" style="margin:0">${esc(clsName(c.class_id))}${c.subject_id ? " · " + esc(subjName(c.subject_id)) : ""} · ${esc(fmtD(c.day))} · ${esc(lessonWhen(c))}</p>
    <label class="f">What should the class do? Where are the resources?<textarea id="wt" rows="5" placeholder="e.g. Maths: page 34 in the workbook, questions 1–10. Reading books are in the blue box. Ahmed needs to sit at the front.">${esc(c.work || "")}</textarea></label>
    <div class="box"><b>Attachments</b><div id="wlist" style="margin:6px 0 10px">${listHtml()}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <label class="btn ghost small" style="cursor:pointer">📎 Add files<input type="file" id="wfile" multiple accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,image/*" hidden></label>
        <label class="btn ghost small" style="cursor:pointer">🎬 Add a video<input type="file" id="wvid" accept="video/*" hidden></label>
        <button type="button" class="btn ghost small" id="wrec">🎙️ Record a voice note</button>
      </div>
      <div class="row" style="gap:8px;margin-top:8px"><input type="url" id="wurl" placeholder="Add a link: a video, website or online worksheet (https://…)" style="flex:1;min-width:220px"><button type="button" class="btn ghost small" id="wadd">Add link</button></div>
      <p class="note" style="margin:6px 0 0">Worksheets, slides, photos of the page to use, a short voice note for the cover teacher, or a video for the class. Up to 50 MB each.</p></div>
    <div class="checks"><label><input type="checkbox" id="wall"> Use the same work for all ${esc(c.absent_id === me.id ? "my" : "their")} cover on ${esc(fmtD(c.day))}</label></div>
    <div class="msg" id="werr" hidden></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" value="cancel">Cancel</button><button class="btn" value="ok" id="wsave">Save</button></div></form>`;
  dlg.showModal(); dlg.onchange = null; dlg.onclick = null;
  const $ = id => document.getElementById(id), redraw = () => { $("wlist").innerHTML = listHtml(); $("wlist").querySelectorAll("[data-rmf]").forEach(b => b.onclick = () => { files.splice(+b.dataset.rmf, 1); redraw(); }); };
  redraw();
  const addBlobs = (list, kind) => { for (const f of list) { if (f.size > 50 * 1024 * 1024) { alert(`“${f.name}” is larger than 50 MB.`); continue; } files.push({ kind, name: f.name, blob: f }); } redraw(); };
  $("wfile").onchange = e => { addBlobs(e.target.files, "file"); e.target.value = ""; };
  $("wvid").onchange = e => { addBlobs(e.target.files, "video"); e.target.value = ""; };
  $("wadd").onclick = () => { const u = $("wurl").value.trim(); if (!/^https?:\/\//i.test(u)) return alert("Please paste a full link that starts with https://"); files.push({ kind: "link", url: u, name: u.replace(/^https?:\/\/(www\.)?/i, "").slice(0, 50) }); $("wurl").value = ""; redraw(); };
  $("wrec").onclick = async () => {
    if (rec && rec.state === "recording") { rec.stop(); return; }
    if (!navigator.mediaDevices || !window.MediaRecorder) return alert("Voice recording isn’t available in this browser. You can attach an audio file instead.");
    try { const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); chunks = [];
      rec = new MediaRecorder(stream); rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.onstop = () => { stream.getTracks().forEach(x => x.stop()); const type = rec.mimeType || "audio/webm", ext = /mp4/.test(type) ? "m4a" : "webm";
        voiceBlob = new File(chunks, `Voice note ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.${ext}`, { type });
        files.push({ kind: "voice", name: voiceBlob.name, blob: voiceBlob }); $("wrec").textContent = "🎙️ Record another voice note"; redraw(); };
      rec.start(); $("wrec").textContent = "⏹ Stop recording"; } catch (_) { alert("Please allow the microphone to record a voice note."); } };
  document.getElementById("wf").onsubmit = async e => { if (e.submitter && e.submitter.value === "cancel") { if (rec && rec.state === "recording") rec.stop(); return; } e.preventDefault();
    if (rec && rec.state === "recording") return alert("Please stop the recording first.");
    const sv = $("wsave"); sv.disabled = true; sv.textContent = "Saving…";
    try {
      const out = [];
      for (const f of files) { if (!f.blob) { out.push(f); continue; }
        const path = `${school.id}/${c.absent_id || "x"}/${c.day}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`;
        const up = await sb.storage.from("cover-work").upload(path, f.blob, { contentType: f.blob.type || undefined });
        if (up.error) throw new Error(/bucket/i.test(up.error.message) ? "Please run the cover attachments database step first." : up.error.message);
        out.push({ kind: f.kind, name: f.name, path, at: new Date().toISOString() }); }
      const txt = $("wt").value; let ids = [c.id];
      if ($("wall").checked) { const r = await sb.from("staff_cover").select("id").eq("absent_id", c.absent_id).eq("day", c.day); ids = (r.data || []).map(x => x.id); }
      for (const id of ids) { const { error } = await sb.rpc("cover_work", { p_cover: id, p_work: txt }); if (error) throw error;
        const r2 = await sb.rpc("cover_files", { p_cover: id, p_files: out }); if (r2.error) throw new Error(/cover_files/.test(r2.error.message) ? "Please run the cover attachments database step first." : r2.error.message); }
      dlg.close(); toast("Cover work saved."); draw();
    } catch (err) { sv.disabled = false; sv.textContent = "Save"; const m = $("werr"); m.hidden = false; m.textContent = "This wasn’t saved: " + (err.message || err); } };
}

// ---------- ask for leave / report sick (leaders can add leave for anyone) ----------
function askDialog(sick){
  const t = today();
  dlg.innerHTML = `<form class="dlg" method="dialog" id="af"><h2>${sick ? "Report sick" : "Ask for leave"}</h2>
    ${sick ? '<p class="note" style="margin:0">Sick leave for today is approved straight away, so cover can be arranged. Get well soon.</p>' : ""}
    ${lead ? `<p style="margin:0 0 8px"><b>For:</b> ${esc(me.full_name || "Me")} <span class="note">(you)</span></p>
      <label style="display:flex;gap:8px;align-items:center;margin:0 0 8px;font-weight:600"><input type="checkbox" id="awOn"> I’m asking for another member of staff</label>
      <label class="f" id="awBox" hidden>Which member of staff?<select id="aw"><option value="">Choose…</option>${staff.filter(s => s.id !== me.id).map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join("")}</select></label>` : ""}
    <div class="two"><label class="f">Type<select id="ak">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${(sick ? "sick" : "annual") === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="f">Day or days<select id="ap">${Object.entries(PART).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label></div>
    <div class="two"><label class="f">From<input type="date" id="af1" value="${sick ? t : ""}" required></label><label class="f">To<input type="date" id="af2" value="${sick ? t : ""}" required></label></div>
    <label class="f">Reason or details <span class="note">(only you and school leaders see this)</span><textarea id="ar" rows="3"></textarea></label>
    ${lead ? '<p class="note" style="margin:0">Leave you add for someone else is approved straight away.</p>' : ""}
    <div class="msg" id="ae" hidden></div>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok" id="as">${sick ? "Report sick" : "Send request"}</button></div></form>`;
  dlg.showModal(); dlg.onclick = null;
  dlg.onchange = e => { if (e.target.id === "awOn") { const bx = document.getElementById("awBox"), s = document.getElementById("aw"); bx.hidden = !e.target.checked; if (!e.target.checked) s.value = ""; else s.focus(); }
    if (e.target.id === "af1") { const b = document.getElementById("af2"); if (!b.value || b.value < e.target.value) b.value = e.target.value; } };
  document.getElementById("af").onsubmit = async e => { if (e.submitter && e.submitter.value === "cancel") return; e.preventDefault();
    const g = id => { const el = document.getElementById(id); return el ? el.value : ""; }, er = document.getElementById("ae");
    document.getElementById("as").disabled = true;
    { const on = document.getElementById("awOn"); if (on && on.checked && !g("aw")) { document.getElementById("as").disabled = false; if (er) { er.hidden = false; er.textContent = "Choose the member of staff you’re asking for."; } return; } }
    const { data, error } = await sb.rpc("leave_request", { p_kind: g("ak"), p_from: g("af1"), p_to: g("af2"), p_part: g("ap"), p_reason: g("ar"), p_staff: g("aw") || null });
    if (error) { document.getElementById("as").disabled = false; er.hidden = false; er.textContent = error.message; return; }
    mail({ id: data.id, kind: "request" });
    dlg.close(); toast(data.status === "approved" ? "Done. Cover will now be arranged." : "Request sent to school leaders."); draw(); };
}

// who sent a request for someone else
const byNote = (l, forMe) => l.requested_by && l.requested_by !== l.staff_id ? `<small style="color:var(--plum);font-weight:700">${forMe ? "Submitted for you by " : "Submitted by "}${esc(nameOf(l.requested_by))}</small>` : "";

// ---------- requests (leaders) ----------
async function requests(){
  const p = document.getElementById("pane");
  const r = await sb.from("staff_leave").select("*").eq("school_id", String(school.id)).eq("status", "pending").order("from_date"); if (r.error) throw r.error;
  const L = r.data || [], away = (await sb.rpc("staff_away", { p_from: today(), p_to: addD(today(), 120) })).data || [];
  p.innerHTML = L.length ? L.map(l => { const clash = away.filter(a => a.staff_id !== l.staff_id && a.to_date >= l.from_date && a.from_date <= l.to_date);
    return `<div class="lv"><div class="grow"><b>${esc(nameOf(l.staff_id))}</b> · ${esc(KINDS[l.kind])}<small>${esc(when(l))} · ${days(l)} school day${days(l) === 1 ? "" : "s"}${l.reason ? " · " + esc(l.reason) : ""}</small>${byNote(l)}
      ${clash.length ? `<small style="color:var(--amber)">Also away then: ${esc([...new Set(clash.map(a => a.name))].join(", "))}</small>` : ""}</div>
      <button class="btn small" data-d="${l.id}|approve">Approve</button><button class="btn ghost small" data-d="${l.id}|decline">Decline</button></div>`; }).join("")
    : '<div class="card empty"><p class="note">No leave requests waiting.</p></div>';
  p.querySelectorAll("[data-d]").forEach(b => b.onclick = async () => { const [id, a] = b.dataset.d.split("|");
    const note = a === "decline" ? prompt("Add a short note for them (optional):", "") : ""; if (note === null) return;
    const { error } = await sb.rpc("leave_decide", { p_leave: id, p_action: a, p_note: note || null }); if (error) return alert(error.message);
    mail({ id, kind: "decided" }); toast(a === "approve" ? "Approved. Their classes are now on the cover list." : "Declined."); draw(); });
}

// ---------- arrange cover (leaders) ----------
async function cover(){
  const p = document.getElementById("pane"), d = ui.day;
  const dow = (new Date(d + "T12:00:00").getDay() || 7);
  const [cv, aw, wk, tt] = await Promise.all([sb.from("staff_cover").select("*").eq("school_id", String(school.id)).eq("day", d),
    sb.rpc("staff_away", { p_from: d, p_to: d }), sb.from("staff_cover").select("cover_id").eq("school_id", String(school.id)).gte("day", addD(d, -6)).lte("day", d).not("cover_id", "is", null),
    sb.from("timetable_slots").select("teacher_id,period_id,class_id,subject_id,day").eq("school_id", String(school.id))]);
  const allTT = tt.data || []; tt.data = allTT.filter(x => +x.day === dow);
  const PO = TTP().map(p => p.id), pord = c => { const i = PO.indexOf(c.period_id); return i < 0 ? 99 : i; };
  const teaching = (tid, pid) => pid ? (tt.data || []).filter(x => x.teacher_id === tid && x.period_id === pid).map(x => clsName(x.class_id)) : [];
  if (cv.error) throw cv.error;
  const rows = (cv.data || []).sort((a, b) => String(nameOf(a.absent_id)).localeCompare(nameOf(b.absent_id)) || pord(a) - pord(b) || clsName(a.class_id).localeCompare(clsName(b.class_id), undefined, { numeric: true }));
  const awayIds = new Set((aw.data || []).map(a => a.staff_id)), load = {}, week = {};
  rows.forEach(c => { if (c.cover_id) load[c.cover_id] = (load[c.cover_id] || 0) + 1; });
  (wk.data || []).forEach(c => week[c.cover_id] = (week[c.cover_id] || 0) + 1);
  const open = rows.filter(c => !c.cover_id).length;
  /* who is free for each lesson: not away, not teaching then, not already covering then. Best first: knows the class, teaches the subject, fewest covers today and this week. */
  const NOTEACH = ["office", "it", "nurse"], P = TTP();
  const pInfo = pid => P.find(x => x.id === pid);
  const busy = (tid, pid, extra) => (tt.data || []).some(x => x.teacher_id === tid && x.period_id === pid) || rows.some(r => r.cover_id === tid && r.period_id === pid) || (extra || []).some(a => a[0] === tid && a[1] === pid);
  const knows = (tid, cid) => allTT.some(x => x.teacher_id === tid && String(x.class_id) === String(cid));
  const teachesSubj = (tid, sid) => !!sid && allTT.some(x => x.teacher_id === tid && x.subject_id === sid);
  const score = (s, c, extraLoad) => (knows(s.id, c.class_id) ? 6 : 0) + (teachesSubj(s.id, c.subject_id) ? 2 : 0) - 3 * ((load[s.id] || 0) + (extraLoad[s.id] || 0)) - (week[s.id] || 0) - (["principal", "vice_principal", "head_section"].includes(s.job) ? 4 : 0);
  const suggest = (c, extra, extraLoad) => !c.period_id ? [] : staff.filter(s => s.id !== c.absent_id && !awayIds.has(s.id) && !NOTEACH.includes(s.job) && s.role !== "checker" && !busy(s.id, c.period_id, extra))
    .map(s => [s, score(s, c, extraLoad || {})]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
  const why = (s, c) => [knows(s.id, c.class_id) ? "knows the class" : "", teachesSubj(s.id, c.subject_id) ? "teaches " + subjName(c.subject_id) : "", (load[s.id] || 0) ? `${load[s.id]} cover today` : "no cover today", week[s.id] ? `${week[s.id]} this week` : ""].filter(Boolean).join(" · ");
  const opts = c => `<option value="">Choose who covers…</option>${staff.filter(s => s.id !== c.absent_id).map(s => `<option value="${s.id}" ${c.cover_id === s.id ? "selected" : ""} ${awayIds.has(s.id) ? "disabled" : ""}>${esc(s.full_name)}${awayIds.has(s.id) ? " (away)" : teaching(s.id, c.period_id).length ? ` (teaching ${teaching(s.id, c.period_id).join(", ")})` : load[s.id] ? ` (${load[s.id]} today` + (week[s.id] ? `, ${week[s.id]} this week)` : ")") : week[s.id] ? ` (${week[s.id]} this week)` : ""}</option>`).join("")}`;
  const groups = {}; rows.forEach(c => (groups[c.absent_id || "x"] = groups[c.absent_id || "x"] || []).push(c));
  p.innerHTML = `<div class="row" style="margin-bottom:12px"><button class="btn ghost small" id="dp">←</button><input type="date" id="dd" value="${d}" style="width:auto"><button class="btn ghost small" id="dn">→</button>
      <b>${esc(new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }))}</b><span style="flex:1"></span>
      ${open ? `<button class="btn small" id="autoc">Suggest cover for all (${open})</button>` : ""}<button class="btn ghost small" id="addc">+ Add a cover lesson</button><button class="btn ghost small" id="prc">Print the cover sheet</button></div>
    <div class="metrics"><div class="metric"><span>Staff away</span><b>${awayIds.size}</b></div><div class="metric"><span>Lessons to cover</span><b>${rows.length}</b></div><div class="metric"><span>Not arranged yet</span><b style="color:${open ? "var(--red)" : "var(--sage)"}">${open}</b></div></div>
    ${rows.length ? Object.entries(groups).map(([aid, list]) => `<div class="card"><h2>${aid === "x" ? "Other cover" : "For " + esc(nameOf(aid))}</h2>
      ${list.sort((a, b) => pord(a) - pord(b)).map(c => `<div class="cv" style="${c.cover_id ? "" : "background:#FFF8EC;border-radius:12px;padding:10px"}"><div><b>${esc(clsName(c.class_id) || "—")}</b><br><span class="note">${esc(lessonWhen(c))}</span></div>
        <div>${c.subject_id ? `<b>${esc(subjName(c.subject_id))}</b>` : '<b>Class teacher</b>'}${attHtml(c)}${c.work ? `<p style="margin:4px 0 0;white-space:pre-line;font-size:14px">${esc(c.work)}</p>` : '<p class="note" style="margin:4px 0 0">No cover work yet.</p>'}
          <p style="margin:4px 0 0"><button class="mini" data-work="${c.id}">${c.work ? "Edit" : "Add"} work</button> <button class="mini" data-del="${c.id}">Remove</button></p></div>
        <div><select data-cov="${c.id}">${opts(c)}</select>
          ${c.cover_id ? `<p class="note" style="margin:6px 0 0;color:var(--sage)">Covered by <b>${esc(nameOf(c.cover_id))}</b></p>` : !c.period_id ? '<p class="note" style="margin:6px 0 0">All day: choose someone above.</p>' : (() => { const S = suggest(c); return S.length ? `<p class="note" style="margin:8px 0 4px"><b>Suggested (free then):</b></p>${S.map((s, i) => `<button class="btn ${i ? "ghost" : ""} small" data-pick="${c.id}|${s.id}" title="${esc(why(s, c))}" style="margin:0 4px 4px 0">${esc(s.full_name)}</button>`).join("")}<p class="note" style="margin:2px 0 0;font-size:12.5px">${esc(why(S[0], c))}</p>` : '<p class="note" style="margin:6px 0 0;color:var(--red)">No one is free this period.</p>'; })()}</div></div>`).join("")}</div>`).join("")
      : '<div class="card empty"><p class="note">No cover needed on this day.</p></div>'}`;
  const go = n => { ui.day = n; cover(); };
  document.getElementById("dp").onclick = () => go(addD(d, -1)); document.getElementById("dn").onclick = () => go(addD(d, 1));
  document.getElementById("dd").onchange = e => e.target.value && go(e.target.value);
  p.querySelectorAll("[data-cov]").forEach(s => s.onchange = async () => { const id = s.dataset.cov;
    const { error } = await sb.from("staff_cover").update({ cover_id: s.value || null }).eq("id", id); if (error) return alert("This wasn’t saved: " + error.message);
    if (s.value) mail({ id, kind: "cover" }); toast(s.value ? `${nameOf(s.value)} will cover. They’ll get an email.` : "Removed."); cover(); });
  p.querySelectorAll("[data-work]").forEach(b => b.onclick = () => workDialog(rows.find(c => c.id === b.dataset.work)));
  wireAtt(p);
  p.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { if (!confirm("Remove this cover lesson?")) return; const { error } = await sb.from("staff_cover").delete().eq("id", b.dataset.del); if (error) return alert(error.message); cover(); });
  document.getElementById("addc").onclick = () => addCover(d);
  const assign = async (id, tid) => { const { error } = await sb.from("staff_cover").update({ cover_id: tid }).eq("id", id); if (error) { alert("This wasn’t saved: " + error.message); return false; } mail({ id, kind: "cover" }); return true; };
  p.querySelectorAll("[data-pick]").forEach(b => b.onclick = async () => { const [id, tid] = b.dataset.pick.split("|"); if (await assign(id, tid)) { toast(`${nameOf(tid)} will cover. They’ll get an email.`); cover(); } });
  /* fill every open lesson with the best free teacher, sharing the cover fairly and never double-booking anyone */
  const au = document.getElementById("autoc"); if (au) au.onclick = () => {
    const extra = [], extraLoad = {}, plan = [];
    rows.filter(c => !c.cover_id && c.period_id).sort((a, b) => pord(a) - pord(b)).forEach(c => { const s = suggest(c, extra, extraLoad)[0]; if (s) { plan.push([c, s]); extra.push([s.id, c.period_id]); extraLoad[s.id] = (extraLoad[s.id] || 0) + 1; } });
    const left = rows.filter(c => !c.cover_id).length - plan.length;
    dlg.innerHTML = `<form class="dlg" method="dialog" id="af"><h2>Suggested cover</h2><p class="note" style="margin-top:0">Check the plan, then confirm. Each teacher gets an email. You can still change any lesson afterwards.</p>
      ${plan.length ? `<div class="tablewrap"><table class="reg"><tr><th>When</th><th>Class</th><th>For</th><th>Covered by</th></tr>${plan.map(([c, s]) => `<tr><td>${esc(lessonWhen(c))}</td><td>${esc(clsName(c.class_id))}${c.subject_id ? " · " + esc(subjName(c.subject_id)) : ""}</td><td>${esc(nameOf(c.absent_id))}</td><td><b>${esc(s.full_name)}</b><br><span class="note">${esc(why(s, c))}</span></td></tr>`).join("")}</table></div>` : '<p>No one is free for the open lessons.</p>'}
      ${left ? `<p class="note" style="color:var(--amber)">${left} lesson${left === 1 ? "" : "s"} still need someone (all day, or no one free). Choose them by hand.</p>` : ""}
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button>${plan.length ? `<button class="btn" value="ok">Confirm ${plan.length} cover lesson${plan.length === 1 ? "" : "s"}</button>` : ""}</div></form>`;
    dlg.showModal(); dlg.onchange = null; dlg.onclick = null;
    document.getElementById("af").onsubmit = async e => { if (e.submitter && e.submitter.value === "cancel") return; e.preventDefault();
      let n = 0; for (const [c, s] of plan) if (await assign(c.id, s.id)) n++; dlg.close(); toast(`${n} cover lesson${n === 1 ? "" : "s"} arranged. Everyone has an email.`); cover(); };
  };
  document.getElementById("prc").onclick = () => printCover(d, rows);
}
function addCover(d){
  dlg.innerHTML = `<form class="dlg" method="dialog" id="cf"><h2>Add a cover lesson</h2><p class="note" style="margin:0">For cover that isn’t from a leave request, such as a teacher on a trip or in a meeting.</p>
    <div class="two"><label class="f">Day<input type="date" id="c1" value="${d}" required></label><label class="f">Class<select id="c2" required><option value="">Choose…</option>${classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label></div>
    <div class="two"><label class="f">When<input type="text" id="c3" value="All day" placeholder="e.g. Period 3, or 10:00–10:45"></label><label class="f">Subject (optional)<select id="c4"><option value="">Class teacher</option>${(C.subjects || []).map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label></div>
    <label class="f">Teacher who is out (optional)<select id="c5"><option value="">—</option>${staff.map(s => `<option value="${s.id}">${esc(s.full_name)}</option>`).join("")}</select></label>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="ok">Add</button></div></form>`;
  dlg.showModal(); dlg.onchange = null; dlg.onclick = null;
  document.getElementById("cf").onsubmit = async e => { if (e.submitter && e.submitter.value === "cancel") return; e.preventDefault();
    const g = id => document.getElementById(id).value;
    const { error } = await sb.from("staff_cover").insert({ school_id: String(school.id), day: g("c1"), class_id: g("c2"), period: g("c3").trim() || "All day", subject_id: g("c4") || null, absent_id: g("c5") || null, created_by: me.id });
    if (error) return alert("This wasn’t saved: " + error.message); dlg.close(); ui.day = g("c1"); cover(); };
}
function printCover(d, rows){
  const w = window.open("", "_blank"); if (!w) return alert("Please allow pop-ups to print.");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Cover ${d}</title><style>body{font-family:Arial,sans-serif;font-size:13px;margin:24px}h1{font-size:19px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #bbb;padding:7px;text-align:left;vertical-align:top}th{background:#f0ecf5}</style></head><body>
    <h1>${esc(school.name || "")}: cover for ${esc(new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}</h1>
    <table><thead><tr><th>Class</th><th>When</th><th>Subject</th><th>Teacher away</th><th>Covered by</th><th>Cover work</th></tr></thead><tbody>
    ${rows.map(c => `<tr><td>${esc(clsName(c.class_id))}</td><td>${esc(lessonWhen(c))}</td><td>${esc(subjName(c.subject_id) || "Class teacher")}</td><td>${esc(c.absent_id ? nameOf(c.absent_id) : "")}</td><td><b>${esc(c.cover_id ? nameOf(c.cover_id) : "NOT ARRANGED")}</b></td><td style="white-space:pre-line">${esc(c.work || "")}${(c.files || []).length ? `<br><i>+ ${c.files.length} attachment${c.files.length === 1 ? "" : "s"} in Nestopia (${esc([...new Set(c.files.map(f => ATT[f.kind][1]))].join(", "))})</i>` : ""}</td></tr>`).join("")}
    </tbody></table><script>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
}

// ---------- who's away (everyone, no reasons) ----------
async function away(){
  const p = document.getElementById("pane"), t = today();
  const { data, error } = await sb.rpc("staff_away", { p_from: t, p_to: addD(t, 30) }); if (error) throw error;
  const A = data || [];
  p.innerHTML = `<div class="card"><h2>Staff away in the next 30 days</h2>${A.length ? A.map(a => `<div class="lv"><div class="grow"><b>${esc(a.name || "")}</b><small>${esc(when(a))}</small></div>${a.from_date <= t && a.to_date >= t ? '<span class="cnt warn">Away today</span>' : ""}</div>`).join("") : '<p class="note">Nobody is away.</p>'}</div>`;
}

// ---------- leave record (leaders) ----------
async function record(){
  const p = document.getElementById("pane");
  let r = await sb.from("staff_leave").select("id,staff_id,kind,from_date,to_date,part,reason,requested_by,decided_by").eq("school_id", String(school.id)).eq("status", "approved").gte("to_date", yearStart()).order("from_date", { ascending: false });
  if (r.error) r = await sb.from("staff_leave").select("staff_id,kind,from_date,to_date,part").eq("school_id", String(school.id)).eq("status", "approved").gte("to_date", yearStart()); if (r.error) throw r.error;
  const T = {}; (r.data || []).forEach(l => { const x = T[l.staff_id] = T[l.staff_id] || { total: 0 }; x[l.kind] = (x[l.kind] || 0) + days(l); x.total += days(l); });
  const kinds = Object.keys(KINDS).filter(k => Object.values(T).some(x => x[k]));
  const list = staff.filter(s => T[s.id]).sort((a, b) => T[b.id].total - T[a.id].total);
  p.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">Approved leave since August (school days)</h2><p class="note" style="margin:4px 0 0">Tap a name to see each leave, with who submitted and approved it.</p></div><button class="btn ghost small" id="dl">Download</button></div>
    ${list.length ? `<div class="tablewrap"><table class="reg"><thead><tr><th>Staff</th>${kinds.map(k => `<th>${KINDS[k]}</th>`).join("")}<th>Total</th></tr></thead><tbody>
    ${list.map(s => `<tr data-rs="${s.id}" style="cursor:pointer"><td><b>${esc(s.full_name)}</b> <span class="note">▸</span></td>${kinds.map(k => `<td>${T[s.id][k] || ""}</td>`).join("")}<td><b>${T[s.id].total}</b></td></tr>
      <tr data-rd="${s.id}" hidden><td colspan="${kinds.length + 2}" style="background:#FAF7FC">${(r.data || []).filter(l => l.staff_id === s.id).map(l => `<div style="padding:6px 0;border-bottom:1px solid var(--line)"><b>${esc(KINDS[l.kind])}</b> · ${esc(when(l))} · ${days(l)} day${days(l) === 1 ? "" : "s"}${l.reason ? ` · <span class="note">${esc(l.reason)}</span>` : ""}<br><span class="note">Submitted by ${l.requested_by ? esc(l.requested_by === l.staff_id ? nameOf(l.staff_id) + " (themselves)" : nameOf(l.requested_by)) : "not recorded (before December 2026)"}${l.decided_by ? " · approved by " + esc(nameOf(l.decided_by)) : ""}</span></div>`).join("")}</td></tr>`).join("")}</tbody></table></div>` : '<p class="note">No approved leave yet this school year.</p>'}</div>`;
  p.querySelectorAll("[data-rs]").forEach(tr => tr.onclick = () => { const d = p.querySelector(`[data-rd="${tr.dataset.rs}"]`); d.hidden = !d.hidden; tr.querySelector(".note").textContent = d.hidden ? "▸" : "▾"; });
  document.getElementById("dl").onclick = () => { const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [["Staff", ...kinds.map(k => KINDS[k].replace(/^\S+\s/, "")), "Total"].map(q).join(",")].concat(list.map(s => [s.full_name, ...kinds.map(k => T[s.id][k] || 0), T[s.id].total].map(q).join(",")));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + lines.join("\n")], { type: "text/csv" })); a.download = "leave-record.csv"; a.click(); };
}
start();
