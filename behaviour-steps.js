/* Nestopia · Positive Steps 🌱 — positive first; formal steps only for the chosen grades (Grades 4 and 5 by default),
   and for serious incidents in younger grades. Uses the globals of behaviour.html:
   sb, me, school, lead, classes, studs, evs, cfg, esc, toast, dlg, fmt, ymd, avOf, emOf */
/* The ladder is the school's own: Behaviour › Settings can add, remove and rename steps, say who is responsible,
   what moves a child up, and what has to happen at each step. These are only the starting values. */
const STEP_TASKS = [["parent", "Contact parents"], ["meeting", "Hold a meeting"], ["agreement", "Write “My agreement”"], ["card", "Start a daily card"], ["review", "Review"]];
const LADDER0 = [
  { icon: "🌱", name: "Reset", what: "Restorative chat and a fresh start.", who: ["class_teacher"], count: 1, level: "", tasks: [] },
  { icon: "💬", name: "Parent check-in", what: "A friendly message to parents that starts with a positive, and a goal of 3 merits this week.", who: ["class_teacher"], count: 3, level: "", tasks: ["parent"] },
  { icon: "🤝", name: "Support meeting", what: "Meeting with the student, parents, class teacher and coordinator, and a “My agreement” with 2 or 3 positive targets.", who: ["coordinator", "class_teacher"], count: 5, level: "medium", tasks: ["meeting", "agreement", "review"] },
  { icon: "🧭", name: "Extra support", what: "A school leader meets the family. Support plan, and an Inclusion referral or wellbeing concern if needed.", who: ["principal", "vice_principal", "head_section", "inclusion"], count: 0, level: "high", tasks: ["meeting", "card", "review"] }];
let STEPS = {};
const ladder = () => { const c = (typeof cfg === "object" && cfg && cfg.steps) || {}; if (Array.isArray(c.list) && c.list.length) return c.list;
  return LADDER0.map((x, i) => i === 1 ? Object.assign({}, x, { count: c.s2 || 3 }) : i === 2 ? Object.assign({}, x, { count: c.s3 || 5 }) : x); };
const MAXSTEP = () => ladder().length;
const whoText = st => (st.who || []).map(j => window.NestAccess ? NestAccess.jobName(j) : j).join(", ");
function rebuildSteps(){ STEPS = { 0: ["🌟", "Positive first", "No step. Keep catching them being good."] };
  ladder().forEach((st, i) => STEPS[i + 1] = [st.icon || "•", `Step ${i + 1} · ${st.name || "Step " + (i + 1)}`, (st.what || "") + (st.who && st.who.length ? ` Responsible: ${whoText(st)}.` : "")]); }
const stp = k => STEPS[Math.min(k || 0, MAXSTEP())] || STEPS[0];
const stepOf = k => ladder()[Math.min(k || 0, MAXSTEP()) - 1] || {};
const calmText = () => { const d = S().down; return d % 7 === 0 ? (d / 7 === 1 ? "one calm week" : d / 7 + " calm weeks") : d + " calm days"; };
try { rebuildSteps(); } catch (_) {}
const POSITIVE_TIPS = ["Praise a child nearby who’s getting it right", "A calm, quiet reminder of the expectation", "Give a choice: “You can … or …”", "A reset moment, or the calm corner", "Catch them being good later today"];
let files = {}, bhLog = [], setupGrades = [], STAFF = {}, CST = {};
/* a child on a daily card, even if they are not in my own class list */
const stuOf = id => studs.find(x => String(x.id) === String(id)) || CST[String(id)];
const S = () => Object.assign({ grades: null, s2: 3, s3: 5, window: 28, down: 28 }, cfg.steps || {});
const stepGrades = () => { const g = S().grades; if (g && g.length) return g; return setupGrades.filter(x => /(^|\D)(4|5)(\D|$)/.test(x.name)).map(x => x.id); };
const inSteps = s => { const c = classes.find(x => String(x.id) === String(s.class_id)); return !!(c && stepGrades().includes(c.grade_id)); };

async function stepsLoad(){
  try { const set = await sb.from("school_setups").select("config").eq("school_id", school.id).order("updated_at", { ascending: false }).limit(1); setupGrades = (set.data && set.data[0] && set.data[0].config && set.data[0].config.grades) || []; } catch (_) {}
  const [f, l] = await Promise.all([sb.from("bh_files").select("*").eq("school_id", String(school.id)), sb.from("bh_log").select("*").eq("school_id", String(school.id)).order("created_at", { ascending: false }).limit(2000)]);
  if (!Object.keys(STAFF).length) { try { const st = await sb.from("profiles").select("id,full_name,job,role").eq("school_id", school.id); (st.data || []).forEach(x => STAFF[x.id] = x); } catch (_) {} }
  if (f.error) return false; files = {}; (f.data || []).forEach(x => files[x.student_id] = x); bhLog = l.data || []; return true;
}
// Work out each student's step from their recent incidents; step down after a calm spell
async function runSteps(){
  const cf = S(), since = ymd(new Date(Date.now() - (cf.window - 1) * 864e5)), today = ymd(new Date()), changes = [];
  for (const s of studs) {
    const inc = evs.filter(e => String(e.student_id) === String(s.id) && e.kind === "incident" && e.happened_on >= since);
    const steps = inSteps(s), cur = files[String(s.id)] || { step: 0, step_since: today };
    let target = 0; const hasHigh = inc.some(e => e.level === "high"), hasMed = inc.some(e => e.level === "medium" || e.level === "high");
    ladder().forEach((st, i) => { const hit = st.level === "high" ? hasHigh : steps && ((st.level === "medium" && hasMed) || (+st.count > 0 && inc.length >= +st.count)); if (hit) target = Math.max(target, i + 1); });
    let next = Math.min(cur.step || 0, MAXSTEP());
    if (target > cur.step) next = target;
    else if (cur.step > 0 && !inc.length && (new Date(today) - new Date(cur.step_since)) / 864e5 >= cf.down) next = cur.step - 1;
    if (next !== cur.step) changes.push([s, cur.step, next]);
  }
  for (const [s, from, to] of changes) {
    const { error } = await sb.from("bh_files").upsert({ student_id: String(s.id), school_id: String(school.id), step: to, step_since: today, updated_at: new Date().toISOString() });
    if (error) continue;
    files[String(s.id)] = { student_id: String(s.id), step: to, step_since: today };
    const up = to > from, t = up ? `Moved to ${stp(to)[1]}` : to === 0 ? `Back to positive first: ${calmText()}!` : `Stepped down to ${stp(to)[1]}: ${calmText()}`;
    const { data } = await sb.from("bh_log").insert({ school_id: String(school.id), student_id: String(s.id), kind: "step", title: t, data: { from, to, auto: true }, created_by: me.id }).select().single();
    if (data) bhLog.unshift(data);
  }
  return changes.length;
}
const needs = sid => { const f = files[String(sid)]; if (!f || !f.step) return null; const L = bhLog.filter(x => x.student_id === String(sid) && x.created_at.slice(0, 10) >= f.step_since);
  const T = stepOf(f.step).tasks || [];
  if (T.includes("parent") && !L.some(x => x.kind === "parent")) return "Contact parents";
  if (T.includes("meeting") && !L.some(x => x.kind === "meeting")) return "Hold the meeting";
  if (T.includes("agreement") && !L.some(x => x.kind === "agreement")) return "Write “My agreement”";
  if (T.includes("card") && !cards.some(c => c.student_id === String(sid) && c.status === "active") && !cards.some(c => c.student_id === String(sid) && (c.start_on || c.created_at || "").slice(0, 10) >= f.step_since)) return "Start a daily card";
  if (f.review_on && f.review_on < ymd(new Date())) return "Review is due";
  if (cards.some(c => c.student_id === String(sid) && c.status === "active" && c.end_on < ymd(new Date()))) return "Review the daily card";
  return null; };

/* ---------- Steps tab ---------- */
async function stepsPane(){
  const pane = document.getElementById("pane"); pane.innerHTML = '<div class="card"><p class="note">Loading…</p></div>';
  try { await cardsLoad(); } catch (_) {}
  if (!(await stepsLoad())) { pane.innerHTML = '<div class="card"><div class="msg">Positive Steps needs its database step first. Please run the Behaviour steps update in Supabase.</div></div>'; return; }
  const n = await runSteps(); if (n) toast(n + " step change" + (n === 1 ? "" : "s") + " today");
  const mine = studs.filter(s => lead || (typeof myClassIds !== "undefined" && myClassIds.includes(String(s.class_id))));
  const on = mine.filter(s => (files[String(s.id)] || {}).step > 0);
  const gNames = stepGrades().map(g => (setupGrades.find(x => x.id === g) || { name: g }).name).join(" and ") || "the chosen grades";
  pane.innerHTML = `<div class="card" style="background:linear-gradient(160deg,#FFF8E7,#F3EDFA)"><h2>Positive Steps</h2><p style="margin:0">We start with <b>positive reinforcement</b>, always. Steps are only for <b>${esc(gNames)}</b>, and for serious incidents in younger grades. ${calmText().replace(/^./, c => c.toUpperCase())} move${/^one/.test(calmText()) ? "s" : ""} a child down a step.</p>
      <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:6px">${ladder().map((_, i) => i + 1).map(k => `<span class="tag other" title="${esc(stp(k)[2])}">${stp(k)[0]} ${esc(stp(k)[1])}</span>`).join("")}</div></div>
    ${todoHtml(mine)}${ladder().map((_, i) => i + 1).reverse().map(k => { const l = on.filter(s => Math.min(files[String(s.id)].step, MAXSTEP()) === k);
      if (!l.length) return `<div class="card" style="padding-top:14px;padding-bottom:14px"><h2 style="margin:0">${stp(k)[0]} ${esc(stp(k)[1])} <span class="note">(0)</span></h2><p class="note" style="margin:4px 0 0">${esc(stp(k)[2])} No one is on this step at the moment.</p></div>`;
      return `<div class="card"><h2>${stp(k)[0]} ${esc(stp(k)[1])} <span class="note">(${l.length})</span></h2><p class="note" style="margin-top:0">${esc(stp(k)[2])}</p>
        <div class="tablewrap"><table class="reg">${l.map(s => { const f = files[String(s.id)], nd = needs(s.id); return `<tr><td style="width:54px;font-size:30px">${avOf(s.id)}</td><td><button class="nm" data-file="${esc(s.id)}">${esc(s.full_name)}</button><br><span class="note">${esc((classes.find(c => String(c.id) === String(s.class_id)) || {}).name || "")} · since ${fmt(f.step_since)}</span></td>
          <td>${nd ? `<b style="color:var(--amber)">→ ${esc(nd)}</b>` : '<span class="note">Up to date</span>'}</td><td style="text-align:right"><button class="btn small" data-file="${esc(s.id)}">Open the file</button></td></tr>`; }).join("")}</table></div></div>`; }).join("")}
    ${on.length ? "" : '<div class="card"><p class="note" style="margin:0">Nobody is on a step. Keep catching them being good!</p></div>'}`;
  pane.querySelectorAll("[data-file]").forEach(b => b.onclick = () => openFile(b.dataset.file));
}
/* Responsibility comes from the school's behaviour policy (the steps in Settings), not from the access grid:
   the person whose job is responsible for a child's current step can always act on it, even with View-only access. */
const myJob = () => window.NestAccess ? NestAccess.jobOf(me) : "";
const myJobName = () => window.NestAccess ? NestAccess.jobName(myJob()) : "";
/* the principal (and vice principal) can always move a child's step, even with View-only access; so can the person responsible for the current step */
const canStep = s => lead || ["principal", "vice_principal"].includes(myJob()) || isResp(s);
/* daily cards belong to the inclusion team: they start, score and review them. Everyone else sees them and can add a staff comment. */
const isIncl = () => !!me && (me.role === "admin" || myJob() === "inclusion" || !!me.inclusion_lead || !!me.inclusion_head);
const canCard = () => isIncl();
const cardComments = cid => bhLog.filter(x => x.data && String(x.data.card_id) === String(cid)).sort((a, b) => (a.created_at || "").localeCompare(b.created_at || ""));
const cardCommentsHtml = c => { const L = cardComments(c.id);
  return `<div style="margin-top:10px;border-top:1px solid var(--line);padding-top:8px"><b style="font-size:14px">Staff comments</b> <span class="note">(${L.length}) · for staff only, not shown to parents</span>
    ${L.map(x => `<p style="margin:6px 0 0"><span class="note">${fmt(x.event_date || (x.created_at || "").slice(0, 10))} · ${esc((x.data && (x.data.by_job ? x.data.by_job + " (" + (x.data.by || "") + ")" : x.data.by)) || "")}:</span> ${esc((x.data && x.data.text) || "")}</p>`).join("")}
    <div class="row" style="margin-top:6px;gap:6px"><input type="text" data-ccm="${c.id}" placeholder="Add a comment for the inclusion team" style="flex:1;min-width:200px"><button class="btn ghost small" data-ccms="${c.id}" data-mine="1">Add comment</button></div></div>`; };
async function addCardComment(c, txt){
  const { error } = await sb.from("bh_log").insert({ school_id: String(school.id), student_id: String(c.student_id), kind: "note", title: "Comment on the daily card", event_date: ymd(new Date()), created_by: me.id, data: { text: txt, card_id: c.id, by: me.full_name || "", by_job: myJobName() } });
  if (error) { toast(error.message); return false; } await stepsLoad(); toast("Comment added"); return true;
}
const wireCardComments = (root, after) => root.querySelectorAll("[data-ccms]").forEach(b => b.onclick = async () => { const c = cards.find(x => x.id === b.dataset.ccms), inp = root.querySelector(`[data-ccm="${b.dataset.ccms}"]`), txt = inp.value.trim(); if (!c || !txt) return toast("Write a comment first."); if (await addCardComment(c, txt)) after(); });
const isResp = s => { const f = files[String(s.id)]; if (!f || !f.step) return false; const job = myJob();
  if (!(stepOf(f.step).who || []).includes(job)) return false;
  if (["class_teacher", "specialist"].includes(job)) return typeof myClassIds !== "undefined" && myClassIds.includes(String(s.class_id));
  return true; };
const byLabel = x => { const d = x.data || {}, p = STAFF[x.created_by] || {}; const job = d.by_job || (p.job || p.role ? (window.NestAccess ? NestAccess.jobName(NestAccess.jobOf(p)) : "") : "");
  const nm = d.by || p.full_name || ""; return job || nm ? ` <span class="note">· by ${esc(job)}${nm ? (job ? " (" + esc(nm) + ")" : esc(nm)) : ""}</span>` : ""; };
/* the children waiting for me: my job is responsible for their current step, and something still needs doing */
function todoHtml(list){
  const L = list.filter(s => isResp(s) && !!needs(s.id));
  if (!L.length) return "";
  return `<div class="card" style="border-left:5px solid var(--amber)"><h2>To do for you <span class="note">(${L.length})</span></h2><p class="note" style="margin-top:0">You are responsible for these steps as <b>${esc(myJobName())}</b> in your school’s behaviour policy. What you add is shown as yours, and only you can change it.</p>
    <div class="tablewrap"><table class="reg">${L.map(s => { const f = files[String(s.id)]; return `<tr><td style="width:54px;font-size:30px">${avOf(s.id)}</td><td><button class="nm" data-file="${esc(s.id)}">${esc(s.full_name)}</button><br><span class="note">${esc((classes.find(c => String(c.id) === String(s.class_id)) || {}).name || "")} · ${esc(stp(f.step)[1])}</span></td>
      <td><b style="color:var(--amber)">→ ${esc(needs(s.id))}</b></td><td style="text-align:right"><button class="btn small" data-file="${esc(s.id)}">Open the file</button></td></tr>`; }).join("")}</table></div></div>`;
}

/* ---------- The behaviour file ---------- */
const KINDS = { step: "", parent: "", meeting: "", agreement: "", review: "", note: "", evidence: "" };
async function openFile(sid){
  if (!Object.keys(files).length) await stepsLoad();
  try { await cardsLoad(); } catch (_) {}
  const s = studs.find(x => String(x.id) === String(sid)); if (!s) return;
  let allEv = evs.filter(e => String(e.student_id) === String(sid));
  try { const r = await sb.from("behaviour_events").select("*").eq("school_id", school.id).eq("student_id", sid).order("happened_on", { ascending: false }); if (!r.error && r.data) allEv = r.data; } catch (_) {}
  if (window.nestLog) nestLog("behaviour", null, sid);
  const f = files[String(sid)] || { step: 0 }, y0 = (() => { const d = new Date(), y = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; return y + "-08-01"; })();
  const inc = evs.filter(e => String(e.student_id) === String(sid) && e.kind === "incident" && e.happened_on >= y0), mer = evs.filter(e => String(e.student_id) === String(sid) && e.kind === "merit" && e.happened_on >= y0);
  const T = stepOf(f.step).tasks || [];
  const byType = Object.entries(inc.reduce((a, e) => (a[e.category] = (a[e.category] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]);
  const L = bhLog.filter(x => x.student_id === String(sid));
  const who = id => { const p = STAFF[id]; return p ? ` <span class="note">· by ${esc(window.NestAccess ? NestAccess.jobName(NestAccess.jobOf(p)) + " (" + (p.full_name || "") + ")" : p.full_name || "")}</span>` : ""; };
  const GRP = { step: "steps", parent: "parents", meeting: "parents", agreement: "agree", review: "agree", note: "notes", evidence: "notes" };
  const items = [...allEv.filter(e => e.kind === "merit").map(e => [e.happened_on + "T" + (e.created_at || "").slice(11, 19), `<b>Merit${(e.points || 1) > 1 ? " +" + e.points : ""}: ${esc(e.category || "")}</b>${e.details ? ` · ${esc(e.details)}` : ""}${who(e.logged_by)}`, "merits"]),
    ...cards.filter(c => c.student_id === String(sid)).map(c => [c.start_on + "T00:00:00", `<b>Daily card started</b> <span class="note">${fmt(c.start_on)} to ${fmt(c.end_on)} · goal ${c.goal}%${c.status === "ended" ? " · ended" : " · active"}</span>${who(c.created_by)}${(c.targets || []).length ? `<ul style="margin:4px 0 0">${c.targets.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`, "cards"]),
    ...allEv.filter(e => e.kind === "incident").map(e => [e.happened_on + "T" + (e.created_at || "").slice(11, 19), `<b>${esc({ low: "Low", medium: "Medium", high: "High" }[e.level] || "")}: ${esc(e.category)}</b>${e.details ? ` · ${esc(e.details)}` : ""}${e.action ? `<br><span class="note">Action: ${esc(e.action)}</span>` : ""}${e.tried_positive ? ' <span class="note">· positive approach tried first</span>' : ""}${typeof incidentForm === "function" ? `<br><button class="btn ghost small" data-incopen="${esc(e.id)}" data-mine="1" style="margin-top:6px">Open incident</button>` : ""}${e.level === "high" ? (e.status === "open" ? (canStep(s) ? ` <button class="btn small" data-close="${esc(e.id)}" data-mine="1" style="margin-top:6px">Close the case</button>` : ' <b style="color:var(--red)">· open</b>') : ` <span class="lv closed" style="background:#E6F4EA;color:#256B3A;border-radius:999px;padding:2px 10px;font-size:13px;font-weight:600">Case closed</span>${canStep(s) ? ` <button class="btn ghost small" data-reopen="${esc(e.id)}" data-mine="1" style="margin-top:6px">Reopen</button>` : ""}`) : ""}${who(e.logged_by)}`, "incidents"]),
    ...L.map(x => [x.event_date + "T" + x.created_at.slice(11, 19), `${KINDS[x.kind]} <b>${esc(x.title)}</b>${x.data && x.data.auto ? "" : byLabel(x)}${x.created_by === me.id && ["parent", "meeting", "agreement", "note", "review"].includes(x.kind) ? ` <button class="btn ghost small" data-editlog="${esc(x.id)}" data-mine="1">Edit</button>` : ""}${x.data && x.data.edited_at ? ' <span class="note">(edited)</span>' : ""}${x.data && x.data.text ? `<br><span style="white-space:pre-line">${esc(x.data.text)}</span>` : ""}${x.data && x.data.targets ? `<ul style="margin:4px 0 0">${x.data.targets.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${x.file_path ? `<br><a href="#" data-ev="${esc(x.file_path)}">${esc(x.file_name || "Evidence")}</a>` : ""}${["meeting", "agreement"].includes(x.kind) ? `<br><span class="note">${x.parent_ack_at ? "Parents confirmed " + new Date(x.parent_ack_at).toLocaleDateString("en-GB") : x.data && x.data.share === false ? "Not shared with parents" : "Waiting for parents to confirm in the portal"}</span>` : ""}`, x.data && x.data.case ? "incidents" : x.kind === "review" && /daily card/i.test(x.title || "") ? "cards" : GRP[x.kind] || "notes"])].sort((a, b) => b[0].localeCompare(a[0]));
  const grade = (classes.find(c => String(c.id) === String(s.class_id)) || {}).grade_id;
  dlg.innerHTML = `<div class="dlg" style="max-width:880px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div class="row"><span style="font-size:46px">${avOf(sid)}</span><div><h2 style="margin:0">${esc(s.full_name)}</h2><p class="note" style="margin:2px 0 0">${esc((classes.find(c => String(c.id) === String(s.class_id)) || {}).name || "")} · ${inSteps(s) ? "Positive Steps grade" : "No steps in this grade (serious cases only)"}</p></div></div><button class="btn ghost small" data-x>Close</button></div>
    <div class="box" style="background:#FFF8E7"><b style="font-size:18px">${esc(stp(f.step || 0)[1])}</b>${f.step ? ` <span class="note">since ${fmt(f.step_since)}${f.review_on ? " · review " + fmt(f.review_on) : ""}</span>` : ""}<p class="note" style="margin:4px 0 0">${esc(stp(f.step || 0)[2])}</p>
      <p style="margin:8px 0 0"><b>${mer.reduce((a, e) => a + (e.points || 1), 0)}</b> merit points ·  <b>${inc.length}</b> incidents this year${inc.length && mer.length < inc.length * 4 ? ` · <span style="color:var(--amber)">Aim for 4 positives for every correction: catch ${esc(s.full_name.split(" ")[0])} being good today.</span>` : ""}</p>
      ${byType.length ? `<p style="margin:6px 0 0">${byType.map(([k, n]) => `<span class="tag other">${esc(k)} × ${n}</span>`).join("")}</p>` : ""}</div>
    ${(() => { const op = allEv.filter(e => e.kind === "incident" && e.level === "high" && e.status === "open"), hi = allEv.filter(e => e.kind === "incident" && e.level === "high");
      if (op.length && !f.step) return `<div class="box" style="background:#FDECEC;border-color:#F3C2C2;margin-top:8px"><b>${esc(s.full_name.split(" ")[0])} is not on any step.</b> ${op.length} high-level incident${op.length === 1 ? " is" : "s are"} still open.${canStep(s) ? ` <button class="btn small" data-close="${esc(op[0].id)}" data-mine="1">Close the case</button>` : ""}</div>`;
      if (op.length) return `<p style="margin:8px 0 0;color:var(--red);font-weight:600">${op.length} open case${op.length === 1 ? "" : "s"}</p>`;
      return hi.length ? '<p style="margin:8px 0 0;color:#256B3A;font-weight:600">No open cases</p>' : ""; })()}
    ${typeof cardSummaryHtml === "function" ? cardSummaryHtml(sid) : ""}
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:8px 0">${canCard() && !cards.some(c => c.student_id === String(sid) && c.status === "active") ? '<button class="btn small" data-act="card">Start a daily card</button>' : ""}${T.includes("parent") || lead ? '<button class="btn small" data-act="parent">Contact parents</button>' : ""}${T.includes("meeting") || lead ? '<button class="btn small" data-act="meeting">Record a meeting</button>' : ""}${T.includes("agreement") || lead ? '<button class="btn small" data-act="agreement">My agreement</button>' : ""}<button class="btn ghost small" data-act="evidence">Add evidence</button><button class="btn ghost small" data-act="note">Note</button>${f.step && (T.includes("review") || lead) ? '<button class="btn ghost small" data-act="review">Review</button>' : ""}${canStep(s) ? '<button class="btn small" data-act="step" data-mine="1">Change the step</button>' : ""}</div>
    <div class="row" style="justify-content:space-between;align-items:center;margin:14px 0 6px"><h3 style="color:var(--plum);margin:0">Full behaviour history <span class="note">(${items.length})</span></h3><button class="btn ghost small" data-print data-mine="1">Print</button></div>
    <p class="note" style="margin:0 0 6px">Everything recorded for ${esc(s.full_name.split(" ")[0])}, by every member of staff, newest first. This history is read only.</p>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:0 0 6px">${[["all", "All"], ["incidents", " Incidents"], ["merits", " Merits"], ["parents", " Parents and meetings"], ["agree", " Agreements and reviews"], ["cards", " Daily cards"], ["notes", " Notes and evidence"], ["steps", " Steps"]].map(([k, n]) => { const c = k === "all" ? items.length : items.filter(x => x[2] === k).length; return c ? `<button class="btn ${k === "all" ? "" : "ghost "}small" data-tl="${k}" data-mine="1">${n} <span class="note">${c}</span></button>` : ""; }).join("")}</div>
    <div id="tl">${items.length ? items.map(([d, h, k]) => `<div data-k="${k}" style="padding:8px 0;border-top:1px solid var(--line)"><span class="note" style="font-size:12.5px">${fmt(d.slice(0, 10))}</span><br>${h}</div>`).join("") : '<p class="note">Nothing yet.</p>'}</div></div>`;
  dlg.querySelector("[data-x]").onclick = () => { dlg.close(); if (ui.tab === "steps") stepsPane(); };
  dlg.querySelectorAll("[data-ev]").forEach(a => a.onclick = async e => { e.preventDefault(); const { data } = await sb.storage.from("behaviour-evidence").createSignedUrl(a.dataset.ev, 3600); if (data) window.open(data.signedUrl, "_blank"); });
  /* the principal and vice principal keep every action in a child's file, even with View-only access; others keep the actions of the step they are responsible for */
  const head = ["principal", "vice_principal"].includes(myJob());
  if (canCard()) { const cb = dlg.querySelector('[data-act="card"]'); if (cb) cb.setAttribute("data-mine", "1"); }
  if (head || isResp(s)) { const mineActs = new Set([...T, "note", "evidence", "step"]); dlg.querySelectorAll("[data-act]").forEach(b => { if (head || mineActs.has(b.dataset.act)) b.setAttribute("data-mine", "1"); }); }
  dlg.querySelectorAll("[data-act]").forEach(b => b.onclick = () => b.dataset.act === "card" ? startCard(s) : fileAction(s, b.dataset.act));
  dlg.querySelectorAll("[data-editlog]").forEach(b => b.onclick = () => editLog(s, bhLog.find(x => String(x.id) === b.dataset.editlog)));
  dlg.querySelectorAll("[data-tl]").forEach(b => b.onclick = () => { dlg.querySelectorAll("[data-tl]").forEach(x => x.classList.toggle("ghost", x !== b)); dlg.querySelectorAll("#tl [data-k]").forEach(r => r.style.display = b.dataset.tl === "all" || r.dataset.k === b.dataset.tl ? "" : "none"); });
  { const pb = dlg.querySelector("[data-print]"); if (pb) pb.onclick = () => { const w = window.open("", "_blank"); if (!w) return toast("Please allow pop-ups to print.");
    w.document.write(`<html><head><title>${esc(s.full_name)} · Behaviour history</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:24px auto;color:#222}h1{margin:0}.note{color:#666}button{display:none}div[data-k]{padding:8px 0;border-top:1px solid #ddd}</style></head><body><h1>${esc(s.full_name)}</h1><p class="note">${esc(school.name || "")} · Behaviour history · printed ${fmt(ymd(new Date()))}</p>${[...dlg.querySelectorAll("#tl [data-k]")].filter(r => r.style.display !== "none").map(r => r.outerHTML).join("")}</body></html>`); w.document.close(); w.focus(); w.print(); }; }
  dlg.querySelectorAll("[data-close]").forEach(b => b.onclick = () => closeCase(s, allEv.find(x => String(x.id) === b.dataset.close), false));
  dlg.querySelectorAll("[data-reopen]").forEach(b => b.onclick = () => closeCase(s, allEv.find(x => String(x.id) === b.dataset.reopen), true));
  dlg.querySelectorAll("[data-incopen]").forEach(b => b.onclick = () => { const e = evs.find(x => String(x.id) === b.dataset.incopen); if (!e) return; dlg.close(); incidentForm(s, e); });
  wireCardComments(dlg, () => openFile(s.id));
  dlg.querySelectorAll("[data-endcard]").forEach(b => b.onclick = () => endCard(s, cards.find(c => c.id === b.dataset.endcard)));
  dlg.open || dlg.showModal();
}
/* only the person who wrote an entry can change it */
function editLog(s, x){
  if (!x || x.created_by !== me.id) return;
  dlg.innerHTML = `<form class="dlg"><h2>Edit · ${esc(x.title)}</h2><p class="note" style="margin-top:0">${esc(s.full_name)} · only you can change what you wrote.</p><label class="f">Text <textarea name="t" rows="8">${esc((x.data && x.data.text) || "")}</textarea></label>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-back data-mine="1">Back</button><button class="btn" data-mine="1">Save</button></div></form>`;
  const fm = dlg.querySelector("form"); dlg.querySelector("[data-back]").onclick = () => openFile(s.id);
  fm.onsubmit = async e => { e.preventDefault();
    const data = Object.assign({}, x.data || {}, { text: fm.t.value.trim(), edited_at: new Date().toISOString() });
    const { data: up, error } = await sb.from("bh_log").update({ data }).eq("id", x.id).eq("created_by", me.id).select();
    if (error || !up || !up.length) return toast("This couldn’t be saved" + (error ? ": " + error.message : ". The database may need a permission update."));
    await stepsLoad(); toast("Saved"); openFile(s.id); };
  dlg.open || dlg.showModal();
}
/* "who is this from" picker: every school role, or someone else */
const roleSel = label => `<label class="f">${esc(label)} <select name="hb">${(window.NestAccess ? NestAccess.JOBS : [["principal", "Principal"], ["vice_principal", "Vice principal"], ["coordinator", "Coordinator"], ["class_teacher", "Class teacher"]]).map(([k, n]) => `<option value="${esc(n)}" ${k === myJob() ? "selected" : ""}>${esc(n)}</option>`).join("")}<option value="other">Someone else</option></select></label><label class="f" data-hbo style="display:none">Their name and role <input type="text" name="hbo" placeholder="e.g. Ms Hana, school counsellor"></label>`;
const roleWire = fm => { if (fm.hb) fm.hb.onchange = () => { fm.querySelector("[data-hbo]").style.display = fm.hb.value === "other" ? "" : "none"; }; };
const roleVal = fm => !fm.hb ? "" : fm.hb.value === "other" ? fm.hbo.value.trim() : fm.hb.value;
/* close (or reopen) a high-level incident case, and record it in the child's history */
function closeCase(s, e, reopen, after){
  if (!e) return; const today = ymd(new Date());
  dlg.innerHTML = `<form class="dlg"><h2>${reopen ? "Reopen the case" : "Close the case"} · ${esc(s.full_name)}</h2><p class="note" style="margin-top:0">${fmt(e.happened_on)} · High · ${esc(e.category || "")}${e.details ? " · " + esc(e.details) : ""}</p>
    ${roleSel(reopen ? "Who is reopening it" : "Who closed it")}<label class="f">Date <input type="date" name="d" value="${today}"></label>
    <label class="f">${reopen ? "Why is it reopened" : "What was done and the outcome"} <textarea name="t" rows="4" required placeholder="${reopen ? "The behaviour happened again on…" : "Parents met, agreement in place, no repeat for 3 weeks"}"></textarea></label>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-back data-mine="1">Back</button><button class="btn" data-mine="1">${reopen ? "Reopen" : "Close the case"}</button></div></form>`;
  const fm = dlg.querySelector("form"); roleWire(fm);
  dlg.querySelector("[data-back]").onclick = () => after ? (dlg.close(), after()) : openFile(s.id);
  fm.onsubmit = async ev => { ev.preventDefault(); const hb = roleVal(fm), txt = fm.t.value.trim(); if (!hb) return toast("Please write who it is from."); if (!txt) return;
    const { data: up, error } = await sb.from("behaviour_events").update({ status: reopen ? "open" : "resolved" }).eq("id", e.id).select();
    if (error || !up || !up.length) return toast("This couldn’t be saved" + (error ? ": " + error.message : ". The database may need a permission update."));
    e.status = reopen ? "open" : "resolved"; const ev0 = evs.find(x => String(x.id) === String(e.id)); if (ev0) ev0.status = e.status;
    await sb.from("bh_log").insert({ school_id: String(school.id), student_id: String(s.id), kind: "note", event_date: fm.d.value || today, created_by: me.id,
      title: (reopen ? "Case reopened by " : "Case closed by ") + hb + " · " + (e.category || "incident"), data: { text: txt, case: reopen ? "reopened" : "closed", event_id: e.id, held_by: hb, by: me.full_name || "", by_job: myJobName() } });
    await stepsLoad(); toast(reopen ? "Case reopened" : "Case closed");
    if (after) { dlg.close(); after(); } else openFile(s.id); };
  dlg.open || dlg.showModal();
}
function fileAction(s, act){
  const first = s.full_name.split(" ")[0], today = ymd(new Date()), f = files[String(s.id)] || { step: 0 };
  const tpl = `Dear parent,\n\nWe wanted to share something positive first: ${first} has been [something going well].\n\nWe have also noticed [the behaviour] a few times recently. At school we are [what we are doing]. It would really help if you could talk with ${first} about [the expectation] at home.\n\nThis week ${first}’s goal is to earn 3 merits, and we will let you know how it goes.\n\nKind regards,\n${me.full_name || ""}`;
  const F = { parent: ["Contact parents", `${roleSel("Who contacted the parents")}<label class="f">How <select name="how"><option>Message in Nestopia</option><option>Phone call</option><option>Meeting in person</option><option>Note home</option></select></label><label class="f">What was said <textarea name="t" rows="9">${esc(tpl)}</textarea></label><p class="note" style="margin:0">Start with something positive. You can copy this text into a message to the parents.</p>`],
    meeting: ["Record a meeting", `<label class="f">Date <input type="date" name="d" value="${today}"></label>${roleSel("Who is holding the meeting")}<label class="f">Who came <input type="text" name="who" placeholder="Student, mother, class teacher, coordinator"></label><label class="f">${esc(first)}’s voice: what ${esc(first)} said <textarea name="v" rows="2"></textarea></label><label class="f">What we talked about <textarea name="t" rows="3"></textarea></label><label class="f">What we agreed <textarea name="a" rows="2"></textarea></label><div class="checks"><label><input type="checkbox" name="sh" checked> Share with parents in the portal, to confirm</label></div>`],
    agreement: ["My agreement", `${roleSel("Who wrote it with the child")}<p class="note" style="margin-top:0">2 or 3 positive targets, in ${esc(first)}’s words where possible (“I will…”).</p><label class="f">Targets (one per line) <textarea name="tg" rows="4" placeholder="I will put my hand up when I want to talk.\nI will use kind words with my friends.\nI will ask for a calm break when I feel cross."></textarea></label><label class="f">How we’ll help <textarea name="t" rows="2" placeholder="Praise when it goes well; a calm corner; a daily check-in with the teacher"></textarea></label><label class="f">Review on <input type="date" name="r" value="${ymd(new Date(Date.now() + 21 * 864e5))}"></label><div class="checks"><label><input type="checkbox" name="sh" checked> Share with parents in the portal, to confirm</label></div>`],
    review: ["Review", `${roleSel("Who did the review")}<label class="f">How it went <select name="o"><option value="down">Going well: step down</option><option value="same">Some progress: keep going</option><option value="up">Not working: more support (step up)</option></select></label><label class="f">Notes <textarea name="t" rows="3"></textarea></label>`],
    note: ["Note", `${roleSel("Who is this note from")}<label class="f">Note <textarea name="t" rows="4"></textarea></label>`],
    evidence: ["Add evidence", `${roleSel("Who is adding it")}<label class="f">What it is <input type="text" name="ti" placeholder="Witness statement, photo, signed agreement"></label><label class="f">File <input type="file" name="fl" accept="image/*,.pdf,.doc,.docx" required></label><p class="lock">Kept private. Only school leaders and ${esc(first)}’s teachers can open it.</p>`],
    step: ["Change the step", `${roleSel("Who decided")}<label class="f">Step <select name="st">${[0, ...ladder().map((_, i) => i + 1)].map(k => `<option value="${k}" ${k === f.step ? "selected" : ""}>${stp(k)[1]}</option>`).join("")}</select></label><label class="f">Why <textarea name="t" rows="2"></textarea></label>`] }[act];
  dlg.innerHTML = `<form class="dlg"><h2>${F[0]} · ${esc(s.full_name)}</h2>${F[1]}<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-back>Back</button><button class="btn">Save</button></div></form>`;
  const fm = dlg.querySelector("form"); dlg.querySelector("[data-back]").onclick = () => openFile(s.id);
  roleWire(fm);
  fm.onsubmit = async e => { e.preventDefault(); const v = n => fm[n] ? fm[n].value.trim() : ""; const hb = roleVal(fm);
    if (fm.hb && !hb) return toast("Please write who it is from.");
    const row = { school_id: String(school.id), student_id: String(s.id), kind: act, created_by: me.id, event_date: today, data: {} };
    if (act === "parent") { row.title = "Parents contacted by " + hb + " · " + v("how"); row.data = { text: v("t"), how: v("how") }; try { await navigator.clipboard.writeText(v("t")); toast("Copied: paste it into your message to the parents."); } catch (_) {} }
    if (act === "meeting") { row.title = "Support meeting" + (hb ? " held by " + hb : "") + (v("who") ? " · with " + v("who") : ""); row.event_date = v("d") || today; row.data = { held_by: hb, text: [v("v") && "Student’s voice: " + v("v"), v("t") && "Discussed: " + v("t"), v("a") && "Agreed: " + v("a")].filter(Boolean).join("\n"), share: fm.sh.checked }; }
    if (act === "agreement") { const tg = v("tg").split("\n").map(x => x.trim()).filter(Boolean); if (!tg.length) return toast("Add at least one target."); row.title = "My agreement, written with " + hb; row.data = { targets: tg, text: v("t") ? "How we’ll help: " + v("t") : "", share: fm.sh.checked, review_on: v("r") };
      await sb.from("bh_files").upsert({ student_id: String(s.id), school_id: String(school.id), step: Math.min(MAXSTEP(), Math.max((ladder().findIndex(x => (x.tasks || []).includes("agreement")) + 1) || 0, f.step || 0)), step_since: f.step_since || today, review_on: v("r") || null, updated_at: new Date().toISOString() }); }
    if (act === "review") { const o = v("o"), to = Math.max(0, Math.min(MAXSTEP(), (f.step || 0) + (o === "down" ? -1 : o === "up" ? 1 : 0))); row.title = "Review by " + hb + ": " + { down: "going well, step down", same: "keep going", up: "more support needed" }[o]; row.data = { text: v("t") };
      await sb.from("bh_files").upsert({ student_id: String(s.id), school_id: String(school.id), step: to, step_since: to !== f.step ? today : f.step_since, review_on: o === "same" ? ymd(new Date(Date.now() + 21 * 864e5)) : null, updated_at: new Date().toISOString() }); }
    if (act === "note") { if (!v("t")) return; row.title = "Note from " + hb; row.data = { text: v("t") }; }
    if (act === "step") { const to = +v("st"); row.kind = "step"; if (to === (f.step || 0)) return toast("That is already the current step."); row.title = (to > (f.step || 0) ? "Moved up to " : to === 0 ? "Back to " : "Moved down to ") + stp(to)[1] + " · decided by " + hb; row.data = { text: v("t"), to };
      await sb.from("bh_files").upsert({ student_id: String(s.id), school_id: String(school.id), step: to, step_since: today, updated_at: new Date().toISOString() }); }
    if (act === "evidence") { const file = fm.fl.files[0]; if (!file) return; if (file.size > 15 * 1024 * 1024) return toast("Please choose a file smaller than 15 MB.");
      const path = `${school.id}/${s.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, "_")}`; const up = await sb.storage.from("behaviour-evidence").upload(path, file);
      if (up.error) return toast(up.error.message); row.title = (v("ti") || "Evidence") + " · from " + hb; row.file_path = path; row.file_name = file.name; }
    row.data = Object.assign({}, row.data, { by: me.full_name || me.email || "", by_job: myJobName(), held_by: hb || undefined });
    const { error } = await sb.from("bh_log").insert(row); if (error) return toast(/bh_log/.test(error.message) ? "Please run the Behaviour steps database step first." : error.message);
    await stepsLoad(); toast("Saved"); openFile(s.id); };
  dlg.open || dlg.showModal();
}
// the “positive first” box shown before logging an incident
function positiveFirstHtml(s){
  const steps = s && inSteps(s);
  return `<div class="box" style="background:#FFF8E7;border-color:#F3D98B"><b>Positive first</b><p class="note" style="margin:4px 0 6px">Before logging, have you tried:</p><ul style="margin:0 0 8px;padding-left:20px">${POSITIVE_TIPS.map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    <div class="checks"><label><input type="checkbox" name="tp"> I tried a positive approach first</label></div>${s && !steps ? '<p class="note" style="margin:6px 0 0">In this grade there are no behaviour steps: incidents are logged to spot patterns. Only high-level incidents go to a leader.</p>' : ""}</div>`;
}

/* ---------- Daily behaviour cards (Step 3) ---------- */
let cards = [], cScores = [], cDays = [];
/* the child's timetable drives the daily card: one row per lesson, marked by the teacher of that lesson */
const TTB = { loaded: false, periods: [], days: [], subjects: [], slots: [] };
const dowOf = d => new Date(d + "T00:00:00").getDay() || 7;
const subjName = id => ((TTB.subjects || []).find(s => String(s.id) === String(id)) || {}).name || "";
function rowsForDay(c, d){
  const s = stuOf(c.student_id); if (!s) return null;
  const day = dowOf(d), mine = TTB.slots.filter(x => String(x.class_id) === String(s.class_id) && +x.day === day);
  if (!TTB.periods.length || !TTB.slots.some(x => String(x.class_id) === String(s.class_id))) return null;
  if (!(TTB.days || []).includes(day)) return [];
  return TTB.periods.filter(p => !p.brk && (!p.days || p.days.includes(day))).map(p => { const L = mine.filter(x => x.period_id === p.id);
    return { key: p.name, time: [p.start, p.end].filter(Boolean).join("–"), what: L.map(x => x.subject_id ? subjName(x.subject_id) : x.label || "").filter(Boolean).join(" / "), teachers: L.map(x => x.teacher_id).filter(Boolean) }; });
}
const rowsOrSessions = (c, d) => rowsForDay(c, d) || (c.sessions || []).map(x => ({ key: x, time: "", what: "", teachers: [] }));
const SM = [["😟", "Not yet"], ["😐", "Getting there"], ["😊", "Great"]];
async function cardsLoad(){
  const sid = String(school.id);
  const [a, b, c] = await Promise.all([sb.from("bh_cards").select("*").eq("school_id", sid).order("start_on", { ascending: false }), sb.from("bh_card_scores").select("*").eq("school_id", sid).gte("day", ymd(new Date(Date.now() - 60 * 864e5))), sb.from("bh_card_days").select("*").eq("school_id", sid).gte("day", ymd(new Date(Date.now() - 60 * 864e5)))]);
  if (a.error) return false; cards = a.data || []; cScores = b.data || []; cDays = c.data || [];
  try { const r = await sb.rpc("bh_card_log"); if (!r.error && r.data) { cards = r.data.cards || cards; cScores = r.data.scores || cScores; cDays = r.data.days || cDays; CST = {}; (r.data.students || []).forEach(s => CST[String(s.id)] = s); } } catch (_) {}
  if (!TTB.loaded) { TTB.loaded = true; try { const st = await sb.from("school_setups").select("config").eq("school_id", school.id).order("updated_at", { ascending: false }).limit(1); const C = (st.data && st.data[0] && st.data[0].config) || {};
    /* same default days and periods as the Timetable page, when the school hasn't changed them */
    const P = (id, name, start, end, brk, days) => ({ id, name, start, end, brk: !!brk, days: days || [1, 2, 3, 4, 5] });
    const DEF = { days: [1, 2, 3, 4, 5], periods: [P("p1", "Period 1", "07:45", "08:30"), P("p2", "Period 2", "08:30", "09:15"), P("b1", "Break", "09:15", "09:35", 1), P("p3", "Period 3", "09:35", "10:20"), P("p4", "Period 4", "10:20", "11:05"), P("b2", "Lunch", "11:05", "11:35", 1, [1, 2, 3, 4]), P("p5", "Period 5", "11:35", "12:20", 0, [1, 2, 3, 4]), P("p6", "Period 6", "12:20", "13:05", 0, [1, 2, 3, 4]), P("p7", "Period 7", "13:05", "13:50", 0, [1, 2, 3, 4])] };
    const TT = C.timetable && C.timetable.periods && C.timetable.periods.length ? C.timetable : DEF;
    TTB.periods = TT.periods; TTB.days = TT.days || [1, 2, 3, 4, 5]; TTB.subjects = C.subjects || [];
    const sl = await sb.from("timetable_slots").select("class_id,day,period_id,subject_id,label,teacher_id").eq("school_id", String(school.id)); TTB.slots = sl.data || []; } catch (_) {} }
  return true;
}
const dayPct = (c, d) => { const sc = cScores.filter(x => x.card_id === c.id && x.day === d), slots = rowsOrSessions(c, d).length * c.targets.length; return { pct: sc.length ? Math.round(sc.reduce((a, x) => a + x.score, 0) / (2 * sc.length) * 100) : null, done: sc.length >= slots }; };
const streak = c => { let n = 0; for (let d = new Date(); ymd(d) >= c.start_on; d.setDate(d.getDate() - 1)) { const k = ymd(d), r = cDays.find(x => x.card_id === c.id && x.day === k); if (r && r.star) n++; else if ([0, 6].includes(d.getDay()) || k === ymd(new Date())) continue; else break; } return n; };
function startCard(s){
  const ag = bhLog.find(x => x.student_id === String(s.id) && x.kind === "agreement"), tg = ag && ag.data && ag.data.targets ? ag.data.targets : [];
  dlg.innerHTML = `<form class="dlg"><h2>Start a daily card · ${esc(s.full_name)}</h2>
    <label class="f">Targets (one per line) <textarea name="t" rows="3" required>${esc(tg.join("\n"))}</textarea></label>
    ${TTB.slots.some(x => String(x.class_id) === String(s.class_id)) ? `<p class="box" style="margin:0">The card follows ${esc(s.full_name.split(" ")[0])}’s timetable: one row for each lesson, marked by the teacher of that lesson with a tick or a cross.</p><input type="hidden" name="s" value="${esc(TTB.periods.filter(p => !p.brk).map(p => p.name).join("\n"))}">` : `<label class="f">Parts of the day (one per line) <textarea name="s" rows="4">${esc((cfg.card_sessions || ["Morning", "Before break", "After break", "After lunch"]).join("\n"))}</textarea></label><p class="note" style="margin:0">Tip: add ${esc(s.full_name.split(" ")[0])}’s class timetable in Timetable, and the card will follow it lesson by lesson.</p>`}
    <div class="two"><label class="f">Starts <input type="date" name="a" value="${ymd(new Date())}"></label><label class="f">Ends <input type="date" name="b" value="${ymd(new Date(Date.now() + 13 * 864e5))}"></label></div>
    <div class="two"><label class="f">Goal for a star day (%) <input type="number" name="g" min="10" max="100" value="70"></label><div class="checks" style="align-self:end"><label><input type="checkbox" name="m" checked> Give a merit for each star day</label></div></div>
    <div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-back>Back</button><button class="btn">Start the card</button></div></form>`;
  const f = dlg.querySelector("form"); dlg.querySelector("[data-back]").onclick = () => openFile(s.id);
  f.onsubmit = async e => { e.preventDefault(); const sp = v => v.split("\n").map(x => x.trim()).filter(Boolean), t = sp(f.t.value), ss = sp(f.s.value);
    if (!ss.length) ss.push(...(TTB.periods.filter(p => !p.brk).map(p => p.name)), ...(TTB.periods.length ? [] : ["Morning", "Before break", "After break", "After lunch"]));
    if (!t.length) return toast("Add at least one target.");
    const { error } = await sb.from("bh_cards").insert({ school_id: String(school.id), student_id: String(s.id), targets: t.slice(0, 4), sessions: ss.slice(0, 12), start_on: f.a.value, end_on: f.b.value, goal: +f.g.value || 70, merit_on_star: f.m.checked, created_by: me.id });
    if (error) return toast(/bh_cards/.test(error.message) ? "Please run the daily card database step first." : error.message);
    await sb.from("bh_log").insert({ school_id: String(school.id), student_id: String(s.id), kind: "note", title: "Daily card started", data: { text: "Targets: " + t.join("; ") + "\nUntil " + f.b.value }, created_by: me.id });
    await cardsLoad(); await stepsLoad(); toast("Daily card started"); openFile(s.id); };
  dlg.open || dlg.showModal();
}
function cardSummaryHtml(sid){
  const c = cards.find(x => x.student_id === String(sid) && x.status === "active"); if (!c) return "";
  const days = []; for (let d = new Date(c.start_on + "T00:00:00"); ymd(d) <= ymd(new Date()) && ymd(d) <= c.end_on; d.setDate(d.getDate() + 1)) { const k = ymd(d), p = dayPct(c, k); if (p.pct != null) days.push([k, p.pct]); }
  const over = c.end_on < ymd(new Date());
  return `<div class="box"><b>Daily card</b> <span class="note">${fmt(c.start_on)} to ${fmt(c.end_on)} · goal ${c.goal}% · ${streak(c)} star day${streak(c) === 1 ? "" : "s"} in a row</span>
    ${days.length ? `<div style="display:flex;align-items:flex-end;gap:4px;height:70px;margin-top:8px">${days.map(([d, p]) => `<div title="${fmt(d)}: ${p}%" style="flex:1;max-width:28px;height:${Math.max(6, p)}%;background:${p >= c.goal ? "#3F8A4B" : p >= 50 ? "#C9A227" : "#B4473A"};border-radius:5px 5px 0 0"></div>`).join("")}</div>` : '<p class="note" style="margin:6px 0 0">No scores yet.</p>'}
    ${canCard() ? `<p style="margin:8px 0 0" class="row"><button class="btn ghost small" data-endcard="${c.id}" data-mine="1">${over ? "The card has finished: review it" : "End the card early"}</button></p>` : '<p class="note" style="margin:8px 0 0">The inclusion team runs this card.</p>'}
    ${cardCommentsHtml(c)}</div>`;
}
function endCard(s, c){
  dlg.innerHTML = `<form class="dlg"><h2>Review the daily card · ${esc(s.full_name)}</h2>
    ${roleSel("Who did the review")}<label class="f">How did it go? <select name="o"><option value="down">Targets met: end the card and step down</option><option value="same">Some progress: end the card, keep the step</option><option value="up">Not working: more support (step up)</option></select></label>
    <label class="f">Notes <textarea name="t" rows="3"></textarea></label><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-back>Back</button><button class="btn">Save</button></div></form>`;
  const f = dlg.querySelector("form"); dlg.querySelector("[data-back]").onclick = () => openFile(s.id); roleWire(f);
  f.onsubmit = async e => { e.preventDefault(); const hb = roleVal(f); if (!hb) return toast("Please write who did the review."); const o = f.o.value, cur = (files[String(s.id)] || { step: 0 }).step || 0, to = Math.max(0, Math.min(MAXSTEP(), cur + (o === "down" ? -1 : o === "up" ? 1 : 0)));
    await sb.from("bh_cards").update({ status: "ended", outcome: o }).eq("id", c.id);
    if (to !== cur) await sb.from("bh_files").upsert({ student_id: String(s.id), school_id: String(school.id), step: to, step_since: ymd(new Date()), updated_at: new Date().toISOString() });
    await sb.from("bh_log").insert({ school_id: String(school.id), student_id: String(s.id), kind: "review", title: "Daily card review by " + hb + ": " + { down: "targets met, step down", same: "some progress", up: "more support needed" }[o], data: { text: f.t.value.trim(), held_by: hb, by: me.full_name || "", by_job: myJobName() }, created_by: me.id });
    await cardsLoad(); await stepsLoad(); toast("Saved"); openFile(s.id); };
  dlg.open || dlg.showModal();
}

/* The Daily cards tab: score each part of the day */
/* print daily cards: one page per child, with the day's ticks and crosses (empty boxes can be filled in by hand) */
function printCards(list, d){
  const w = window.open("", "_blank"); if (!w) return toast("Please allow pop-ups to print.");
  const e = x => String(x == null ? "" : x).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  const dl = x => new Date(x + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), dn = dl(d || ymd(new Date())), D0 = d;
  const pages = list.map(it => { const c = it.c || it, d = it.d || D0, dn = dl(d), s = stuOf(c.student_id) || {}, rows = rowsOrSessions(c, d), tt = !!rowsForDay(c, d), p = dayPct(c, d), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {};
    const cn = (classes.find(x => String(x.id) === String(s.class_id)) || {}).name || "";
    return `<section><div class="hd"><div><h1>Daily card · ${e(s.full_name)}</h1><p>${e(cn)} · ${e(dn)}</p><p>Goal ${e(c.goal)}% · until ${e(fmt(c.end_on))}</p></div><div class="sc"><b>${p.pct == null ? "–" : p.pct + "%"}</b>${dr.star ? "<br>Star day!" : ""}</div></div>
      ${rows.length ? `<table><tr><th>${tt ? "Lesson" : "Part of the day"}</th>${c.targets.map(x => `<th>${e(x)}</th>`).join("")}<th>Teacher’s initials</th></tr>
      ${rows.map(r => `<tr><td><b>${e(r.key)}</b>${r.time ? " " + e(r.time) : ""}${r.what || r.teachers.length ? `<br><small>${e(r.what)}${r.teachers.length ? " · " + r.teachers.map(id => e((STAFF[id] || {}).full_name || "")).filter(Boolean).join(", ") : ""}</small>` : ""}</td>
        ${c.targets.map((_, ti) => { const v = (cScores.find(x => x.card_id === c.id && x.day === d && x.session === r.key && x.target_idx === ti) || {}).score; return `<td class="m">${v === 2 ? '<span class="y">✓</span>' : v === 0 ? '<span class="n">✗</span>' : v === 1 ? "~" : ""}</td>`; }).join("")}<td></td></tr>`).join("")}</table>` : "<p>No lessons on this day.</p>"}
      <div class="cm"><b>Comment for home:</b> ${e(dr.comment || "")}</div>
      <div class="sg"><span>Inclusion team: ____________________</span><span>Parent signature: ____________________</span></div></section>`; }).join("");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Daily cards · ${e(dn)}</title><style>
    body{font-family:Arial,Helvetica,sans-serif;color:#222;margin:0}section{padding:18mm 14mm;page-break-after:always}section:last-child{page-break-after:auto}
    .hd{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #444;padding-bottom:8px;margin-bottom:12px}h1{font-size:20px;margin:0 0 4px}.hd p{margin:2px 0;color:#555}
    .sc{text-align:right;font-size:14px}.sc b{font-size:26px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #999;padding:7px;text-align:left;vertical-align:top}th{background:#f1f1f1}
    td.m{text-align:center;font-size:20px;width:90px}.y{color:#2E7D32;font-weight:700}.n{color:#B4473A;font-weight:700}small{color:#555}
    .cm{margin-top:14px;border:1px solid #999;min-height:50px;padding:8px}.sg{display:flex;justify-content:space-between;margin-top:22px;font-size:13px}
    @page{size:A4 landscape;margin:0}</style></head><body>${pages}<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
  w.document.close();
}

/* Card log: every daily card ever started (running, finished, targets met), for the teachers of the child, the inclusion team and leaders */
async function cardLogPane(pane){
  pane.innerHTML = '<div class="card"><p class="note">Loading the card log…</p></div>';
  const sid = String(school.id);
  if (!Object.keys(CST).length) { const [a, b] = await Promise.all([sb.from("bh_card_scores").select("*").eq("school_id", sid), sb.from("bh_card_days").select("*").eq("school_id", sid)]);
    if (!a.error) cScores = a.data || []; if (!b.error) cDays = b.data || []; }
  const INC = canCard(), today = ymd(new Date()), stOf = c => stuOf(c.student_id);
  const clsName = id => (classes.find(x => String(x.id) === String(id)) || {}).name || "";
  const isClassT = c => { const s = stOf(c); return !!s && typeof myClassIds !== "undefined" && myClassIds.includes(String(s.class_id)); };
  const teaches = c => { const s = stOf(c); return !!s && TTB.slots.some(x => String(x.class_id) === String(s.class_id) && x.teacher_id === me.id); };
  /* every card in the school, for every member of staff (view only) */
  const list = cards.filter(c => stOf(c));
  const daysOf = c => [...new Set(cScores.filter(x => x.card_id === c.id).map(x => x.day).concat(cDays.filter(x => x.card_id === c.id).map(x => x.day)))].sort();
  const stat = c => c.status === "ended" ? ({ down: ["Targets met", "var(--sage)"], same: ["Some progress", "var(--amber)"], up: ["More support needed", "#B4473A"] }[c.outcome] || ["Ended", "var(--muted)"]) : c.end_on < today ? ["Finished, review due", "var(--amber)"] : ["Running", "var(--plum)"];
  const sum = c => { const ds = daysOf(c).map(k => dayPct(c, k)).filter(p => p.pct != null), stars = cDays.filter(x => x.card_id === c.id && x.star).length; return { n: ds.length, avg: ds.length ? Math.round(ds.reduce((s, p) => s + p.pct, 0) / ds.length) : null, stars }; };
  const LSEL = ui.lsel = ui.lsel || new Set();
  const clsIds = [...new Set(list.map(c => String(stOf(c).class_id || "")))].filter(Boolean).sort((x, y) => clsName(x).localeCompare(clsName(y), undefined, { numeric: true }));
  pane.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>Daily cards</h2><span class="row" style="gap:6px;margin-left:auto"><button class="btn ghost small" data-cv="day" data-mine="1">Cards for the day</button><button class="btn small" data-cv="log" data-mine="1">Card log</button></span></div>
      <p class="note" style="margin:0">Every daily card is kept here, including finished cards and cards where the targets were met.</p></div>
    <div class="card"><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><input type="search" id="lq" placeholder="Search by name…" value="${esc(ui.lq || "")}" style="flex:1;min-width:180px"><select id="lcls" style="width:auto"><option value="">All classes</option>${clsIds.map(id => `<option value="${esc(id)}" ${ui.lcls === id ? "selected" : ""}>${esc(clsName(id))}</option>`).join("")}</select>
      <select id="lst" style="width:auto"><option value="">All cards</option><option value="run" ${ui.lst === "run" ? "selected" : ""}>Running</option><option value="fin" ${ui.lst === "fin" ? "selected" : ""}>Finished</option><option value="met" ${ui.lst === "met" ? "selected" : ""}>Targets met</option></select></div>
      ${list.length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px;padding:8px 10px;background:#F6F1FA;border-radius:12px"><button class="btn ghost small" id="lsa" data-mine="1">Select all shown</button><button class="btn ghost small" id="lsn" data-mine="1">Clear</button><span style="flex:1"></span>
        <select id="lpk" style="width:auto"><option value="sum">Summary: one page per card</option><option value="all">Every day: one page per day</option></select><button class="btn small" id="lpsel" data-mine="1" disabled>Print selected</button></div>` : ""}
      ${list.length ? `<div class="tablewrap"><table class="reg"><tr><th></th><th>Child</th><th>Class</th><th>Dates</th><th>Targets</th><th>Days scored</th><th>Average</th><th>Star days</th><th>Result</th><th></th></tr>
        ${list.map(c => { const s = stOf(c), m = sum(c), st = stat(c), k = c.status === "ended" && c.outcome === "down" ? "met" : c.status === "ended" || c.end_on < today ? "fin" : "run";
          return `<tr data-lname="${esc(s.full_name.toLowerCase())}" data-lcls="${esc(String(s.class_id || ""))}" data-lst="${k}"><td><input type="checkbox" data-lsel="${c.id}" ${LSEL.has(c.id) ? "checked" : ""} aria-label="Choose ${esc(s.full_name)}"></td><td><b>${esc(s.full_name)}</b>${s.archived ? ' <span class="note">(left)</span>' : ""}</td><td>${esc(clsName(s.class_id))}</td><td style="white-space:nowrap">${fmt(c.start_on)} to ${fmt(c.end_on)}</td><td style="font-size:13px">${c.targets.map(esc).join("<br>")}</td>
            <td>${m.n}</td><td><b style="color:${m.avg == null ? "var(--muted)" : m.avg >= c.goal ? "var(--sage)" : "var(--amber)"}">${m.avg == null ? "–" : m.avg + "%"}</b> <span class="note">goal ${c.goal}%</span></td><td>${m.stars}</td><td><b style="color:${st[1]}">${st[0]}</b></td>
            <td style="white-space:nowrap"><button class="btn ghost small" data-lview="${c.id}" data-mine="1">View</button> <button class="btn ghost small" data-lprint="${c.id}" data-mine="1">Print</button></td></tr>`; }).join("")}</table></div><p class="note" id="lnone" style="display:none">No cards match.</p>`
        : '<p class="note" style="margin:0">No daily cards yet.</p>'}</div>`;
  const flt = () => { const q = (ui.lq || "").trim().toLowerCase(); let n = 0; pane.querySelectorAll("[data-lname]").forEach(r => { const ok = (!q || r.dataset.lname.includes(q)) && (!ui.lcls || r.dataset.lcls === ui.lcls) && (!ui.lst || r.dataset.lst === ui.lst); r.style.display = ok ? "" : "none"; if (ok) n++; }); const no = document.getElementById("lnone"); if (no) no.style.display = n ? "none" : ""; };
  const g = id => document.getElementById(id);
  if (g("lq")) { g("lq").oninput = () => { ui.lq = g("lq").value; flt(); }; g("lcls").onchange = () => { ui.lcls = g("lcls").value; flt(); }; g("lst").onchange = () => { ui.lst = g("lst").value; flt(); }; flt(); }
  pane.querySelectorAll("[data-cv]").forEach(b => b.onclick = () => { ui.cview = b.dataset.cv; cardsPane(); });
  const printAll = c => { const ds = daysOf(c); if (!ds.length) return toast("This card has no scored days yet."); printCards(ds.map(d => ({ c, d }))); };
  /* print several cards from the log */
  const lupd = () => { const n = LSEL.size, bt = g("lpsel"); if (!bt) return; bt.disabled = !n; bt.textContent = n ? `Print selected (${n})` : "Print selected"; pane.querySelectorAll("[data-lsel]").forEach(x => x.checked = LSEL.has(x.dataset.lsel)); };
  pane.querySelectorAll("[data-lsel]").forEach(x => x.onchange = () => { x.checked ? LSEL.add(x.dataset.lsel) : LSEL.delete(x.dataset.lsel); lupd(); });
  if (g("lsa")) { g("lsa").onclick = () => { pane.querySelectorAll("[data-lname]").forEach(r => { if (r.style.display !== "none") LSEL.add(r.querySelector("[data-lsel]").dataset.lsel); }); lupd(); };
    g("lsn").onclick = () => { LSEL.clear(); lupd(); };
    g("lpsel").onclick = () => { const sel = list.filter(c => LSEL.has(c.id)); if (!sel.length) return;
      if (g("lpk").value === "all") { const items = sel.flatMap(c => daysOf(c).map(d => ({ c, d }))); if (!items.length) return toast("The selected cards have no scored days yet."); return printCards(items); }
      printSummary(sel); }; lupd(); }
  const printSummary = sel => { const w = window.open("", "_blank"); if (!w) return toast("Please allow pop-ups to print.");
    const e = x => String(x == null ? "" : x).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const pages = sel.map(c => { const s = stOf(c), m = sum(c), st = stat(c), ds = daysOf(c);
      return `<section><h1>Daily card · ${e(s.full_name)}</h1><p>${e(clsName(s.class_id))} · ${e(fmt(c.start_on))} to ${e(fmt(c.end_on))} · goal ${e(c.goal)}% · <b>${e(st[0])}</b></p>
        <p><b>Targets:</b> ${c.targets.map(e).join(" · ")}</p><p><b>${m.n}</b> days scored · average <b>${m.avg == null ? "–" : m.avg + "%"}</b> · <b>${m.stars}</b> star days</p>
        ${ds.length ? `<table><tr><th>Day</th><th>Score</th><th>Star day</th><th>Comment for home</th></tr>${ds.map(d => { const p = dayPct(c, d), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {};
          return `<tr><td>${e(fmt(d))}</td><td>${p.pct == null ? "–" : p.pct + "%"}</td><td>${dr.star ? "★" : ""}</td><td>${e(dr.comment || "")}</td></tr>`; }).join("")}</table>` : "<p>No days scored yet.</p>"}</section>`; }).join("");
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Daily card log</title><style>body{font-family:Arial,Helvetica,sans-serif;color:#222;margin:0}section{padding:16mm 14mm;page-break-after:always}section:last-child{page-break-after:auto}
      h1{font-size:20px;margin:0 0 6px;border-bottom:2px solid #444;padding-bottom:6px}p{margin:4px 0}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}th,td{border:1px solid #999;padding:6px;text-align:left}th{background:#f1f1f1}@page{size:A4;margin:0}</style></head>
      <body>${pages}<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`); w.document.close(); };
  pane.querySelectorAll("[data-lprint]").forEach(b => b.onclick = () => printAll(cards.find(x => x.id === b.dataset.lprint)));
  pane.querySelectorAll("[data-lview]").forEach(b => b.onclick = () => { const c = cards.find(x => x.id === b.dataset.lview), s = stOf(c), ds = daysOf(c), st = stat(c), m = sum(c);
    const rv = typeof bhLog !== "undefined" ? bhLog.filter(x => x.student_id === c.student_id && /Daily card review/.test(x.title || "") && (x.created_at || "").slice(0, 10) >= c.start_on).sort((x, y) => (y.created_at || "").localeCompare(x.created_at || ""))[0] : null;
    dlg.innerHTML = `<div class="dlg" style="max-width:760px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Daily card · ${esc(s.full_name)}</h2><button class="btn ghost small" data-x data-mine="1">Close</button></div>
      <p class="note">${esc(clsName(s.class_id))} · ${fmt(c.start_on)} to ${fmt(c.end_on)} · goal ${c.goal}% · <b style="color:${st[1]}">${st[0]}</b></p>
      <p style="margin:4px 0"><b>Targets:</b> ${c.targets.map(esc).join(" · ")}</p>
      <p style="margin:4px 0"><b>${m.n}</b> day${m.n === 1 ? "" : "s"} scored · average <b>${m.avg == null ? "–" : m.avg + "%"}</b> · <b>${m.stars}</b> star day${m.stars === 1 ? "" : "s"}</p>
      ${rv ? `<div class="box" style="margin:8px 0"><b>${esc(rv.title)}</b>${rv.data && rv.data.text ? `<br>${esc(rv.data.text)}` : ""}</div>` : ""}
      ${ds.length ? `<div class="tablewrap" style="max-height:50vh;overflow:auto"><table class="reg"><tr><th>Day</th><th>Score</th><th>Star day</th><th>Comment for home</th><th></th></tr>${ds.map(d => { const p = dayPct(c, d), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {};
        return `<tr><td style="white-space:nowrap">${fmt(d)}</td><td><b style="color:${p.pct == null ? "var(--muted)" : p.pct >= c.goal ? "var(--sage)" : "var(--amber)"}">${p.pct == null ? "–" : p.pct + "%"}</b></td><td>${dr.star ? "⭐" : ""}</td><td style="font-size:13px">${esc(dr.comment || "")}</td><td style="white-space:nowrap"><button class="btn ghost small" data-lday="${d}" data-mine="1">Open</button> <button class="btn ghost small" data-lpd="${d}" data-mine="1">Print</button></td></tr>`; }).join("")}</table></div>` : '<p class="note">No days scored yet.</p>'}
      <div class="row" style="justify-content:flex-end;gap:6px;margin-top:10px"><button class="btn ghost" id="lpall" data-mine="1">Print every day</button></div></div>`;
    dlg.querySelector("[data-x]").onclick = () => dlg.close();
    dlg.querySelector("#lpall").onclick = () => printAll(c);
    dlg.querySelectorAll("[data-lpd]").forEach(x => x.onclick = () => printCards([{ c, d: x.dataset.lpd }]));
    dlg.querySelectorAll("[data-lday]").forEach(x => x.onclick = () => { dlg.close(); ui.cview = "day"; ui.cday = x.dataset.lday; ui.copen = ui.copen || new Set(); ui.copen.add(c.id); ui.cq = ""; ui.ccls = ""; cardsPane(); });
    dlg.open || dlg.showModal(); });
}

async function cardsPane(){
  const pane = document.getElementById("pane"); pane.innerHTML = '<div class="card"><p class="note">Loading…</p></div>';
  if (!(await cardsLoad())) { pane.innerHTML = '<div class="card"><div class="msg">Daily cards need their database step first. Please run the daily card update in Supabase.</div></div>'; return; }
  if (!Object.keys(files).length) { try { await stepsLoad(); } catch (_) {} }
  if (ui.cview === "log") return cardLogPane(pane);
  ui.cday = ui.cday || ymd(new Date()); const d = ui.cday, INC = canCard(), day = dowOf(d);
  const stOf = c => stuOf(c.student_id);
  const teachesToday = c => { const s = stOf(c); return !!s && TTB.slots.some(x => String(x.class_id) === String(s.class_id) && +x.day === day && x.teacher_id === me.id); };
  const isClassT = c => { const s = stOf(c); return !!s && typeof myClassIds !== "undefined" && myClassIds.includes(String(s.class_id)); };
  /* who may mark a lesson: the teacher of that lesson; the class teacher for lessons with no teacher set; the inclusion team for any lesson */
  const canMark = (c, r) => INC || r.teachers.includes(me.id) || (!r.teachers.length && isClassT(c));
  const vis = cards.filter(c => c.status === "active" && c.start_on <= d && c.end_on >= d && stOf(c) && (INC || lead || isClassT(c) || teachesToday(c)));
  const mineFirst = vis.sort((a, b) => teachesToday(b) - teachesToday(a));
  const mark = v => v === 2 ? '<b style="color:#2E7D32;font-size:20px">✓</b>' : v === 0 ? '<b style="color:#B4473A;font-size:20px">✗</b>' : v === 1 ? '<b style="color:#C9A227">~</b>' : '<span class="note">·</span>';
  const cardHtml = c => { const s = stOf(c), p = dayPct(c, d), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {}, rows = rowsOrSessions(c, d), tt = !!rowsForDay(c, d);
      const todo = rows.filter(r => canMark(c, r) && c.targets.some((_, ti) => !cScores.some(x => x.card_id === c.id && x.day === d && x.session === r.key && x.target_idx === ti))).length;
      return `<div class="card" data-card="${c.id}" data-cname="${esc((s.full_name || "").toLowerCase())}" data-ccls="${esc(String(s.class_id || ""))}"><div class="row" style="justify-content:flex-end;gap:6px;margin:-6px 0 4px"><button class="btn ghost small" data-cprint="${c.id}" data-mine="1">Print</button>${INC ? "" : `<button class="btn ghost small" data-cclose="${c.id}" data-mine="1">Close</button>`}</div><div class="row" style="justify-content:space-between;align-items:flex-start"><div class="row"><span style="font-size:40px">${avOf(s.id)}</span><div><button class="nm" data-bfile="${esc(s.id)}" style="font-size:18px;font-weight:800">${esc(s.full_name)}</button> <span class="note">${esc((classes.find(x => String(x.id) === String(s.class_id)) || {}).name || "")}</span><br><span class="note">Goal ${c.goal}% · ${streak(c)} star day${streak(c) === 1 ? "" : "s"} in a row · until ${fmt(c.end_on)}</span>${todo ? `<br><b style="color:var(--amber)">${todo} lesson${todo === 1 ? "" : "s"} for you to mark</b>` : ""}</div></div>
          <div style="text-align:right"><b style="font-size:26px;color:${p.pct == null ? "var(--muted)" : p.pct >= c.goal ? "var(--sage)" : "var(--amber)"}">${p.pct == null ? "–" : p.pct + "%"}</b>${dr.star ? '<br><b style="color:#B07A1E">Star day!</b>' : ""}${dr.parent_seen_at ? '<br><span class="note">Parents have seen it</span>' : ""}</div></div>
        ${!rows.length ? '<p class="note" style="margin:8px 0 0">No lessons on this day.</p>' : `<div class="tablewrap" style="margin-top:8px"><table class="reg"><tr><th>${tt ? "Lesson" : "Part of the day"}</th>${c.targets.map(t => `<th style="font-size:13px">${esc(t)}</th>`).join("")}</tr>
          ${rows.map(r => { const ok = canMark(c, r); return `<tr style="${ok && !INC ? "background:#FBF8EC" : ""}"><td><b>${esc(r.key)}</b>${r.time ? ` <span class="note">${esc(r.time)}</span>` : ""}${r.what || r.teachers.length ? `<br><span class="note">${esc(r.what)}${r.teachers.length ? " · " + r.teachers.map(id => esc((STAFF[id] || {}).full_name || "")).filter(Boolean).join(", ") : ""}</span>` : ""}</td>
            ${c.targets.map((t, ti) => { const v = (cScores.find(x => x.card_id === c.id && x.day === d && x.session === r.key && x.target_idx === ti) || {}).score;
              return ok ? `<td style="white-space:nowrap"><button class="btn ${v === 2 ? "" : "ghost"} small" data-sc="${c.id}|${r.key}|${ti}|2" data-mine="1" title="Achieved" style="font-size:16px;padding:4px 12px;${v === 2 ? "background:#2E7D32;border-color:#2E7D32" : ""}">✓</button> <button class="btn ${v === 0 ? "" : "ghost"} small" data-sc="${c.id}|${r.key}|${ti}|0" data-mine="1" title="Not yet" style="font-size:16px;padding:4px 12px;${v === 0 ? "background:#B4473A;border-color:#B4473A" : ""}">✗</button></td>` : `<td style="text-align:center">${mark(v)}</td>`; }).join("")}</tr>`; }).join("")}</table></div>`}
        ${INC ? `<div class="row" style="margin-top:8px"><input type="text" data-cm="${c.id}" value="${esc(dr.comment || "")}" placeholder="A comment for today, for home (start with something positive)" style="flex:1;min-width:220px"><button class="btn ghost small" data-cms="${c.id}" data-mine="1">Save comment for home</button><button class="btn ghost small" data-file="${esc(s.id)}">Open the file</button></div>` : `${dr.comment ? `<p style="margin:8px 0 0"><span class="note">Comment for home:</span> ${esc(dr.comment)}</p>` : ""}`}
        ${cardCommentsHtml(c)}</div>`; };
  /* tiles: leaders open a card only when they want to; search by name or class */
  ui.copen = ui.copen || new Set();
  const todoOf = c => rowsOrSessions(c, d).filter(r => canMark(c, r) && c.targets.some((_, ti) => !cScores.some(x => x.card_id === c.id && x.day === d && x.session === r.key && x.target_idx === ti))).length;
  const isOpen = c => INC || ui.copen.has(c.id) || todoOf(c) > 0;
  const clsName = id => (classes.find(x => String(x.id) === String(id)) || {}).name || "";
  const tileHtml = c => { const s = stOf(c), p = dayPct(c, d), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {}, on = isOpen(c);
    return `<button class="ctile" data-copen="${c.id}" data-mine="1" data-cname="${esc((s.full_name || "").toLowerCase())}" data-ccls="${esc(String(s.class_id || ""))}" style="display:flex;gap:10px;align-items:center;text-align:left;border:2px solid ${on ? "var(--plum)" : "var(--line)"};border-radius:14px;background:${on ? "#F6F1FA" : "#fff"};padding:10px 12px;cursor:pointer;font:inherit">
      <span style="font-size:30px">${avOf(s.id)}</span><span style="flex:1;min-width:0"><b>${esc(s.full_name)}</b><br><span class="note">${esc(clsName(s.class_id))}${todoOf(c) && !INC ? " · to mark" : ""}</span></span>
      <span style="text-align:right"><b style="font-size:18px;color:${p.pct == null ? "var(--muted)" : p.pct >= c.goal ? "var(--sage)" : "var(--amber)"}">${p.pct == null ? "–" : p.pct + "%"}</b>${dr.star ? '<br><span style="color:#B07A1E;font-weight:700;font-size:13px">Star day</span>' : ""}</span></button>`; };
  const clsIds = [...new Set(mineFirst.map(c => String((stOf(c) || {}).class_id || "")))].filter(Boolean).sort((x, y) => clsName(x).localeCompare(clsName(y), undefined, { numeric: true }));
  const listHtml = `<div class="card"><div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px"><input type="search" id="cq" placeholder="Search by name…" value="${esc(ui.cq || "")}" style="flex:1;min-width:180px"><select id="ccls" style="width:auto"><option value="">All classes</option>${clsIds.map(id => `<option value="${esc(id)}" ${ui.ccls === id ? "selected" : ""}>${esc(clsName(id))}</option>`).join("")}</select><span class="note">${mineFirst.length} card${mineFirst.length === 1 ? "" : "s"}${INC ? "" : " · tap a child to open their card"}</span><button class="btn ghost small" id="cprintall" data-mine="1">Print the cards shown</button></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px">${mineFirst.map(tileHtml).join("")}</div><p class="note" id="cnone" style="display:none;margin:8px 0 0">No cards match.</p></div>`;
  pane.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>Daily cards</h2><span class="row" style="gap:6px;margin-left:auto;margin-right:8px"><button class="btn small" data-cv="day" data-mine="1">Cards for the day</button><button class="btn ghost small" data-cv="log" data-mine="1">Card log</button></span><input type="date" id="cday" value="${d}" max="${ymd(new Date())}" style="max-width:180px"></div>
      <p class="note" style="margin:0">Each card follows the child’s timetable. After your lesson, mark each target with a tick (achieved) or a cross (not yet). A day that reaches the goal is a star day.${INC ? "" : " You can mark only your own lessons."}</p></div>
    ${mineFirst.length ? listHtml + mineFirst.filter(isOpen).map(cardHtml).join("")
      : '<div class="card"><p class="note" style="margin:0">No daily cards for you on this day. The inclusion team starts them from a child’s behaviour file.</p></div>'}`;
  wireCardComments(pane, () => cardsPane());
  const cflt = () => { const q = (ui.cq || "").trim().toLowerCase(), k = ui.ccls || ""; let n = 0;
    pane.querySelectorAll("[data-cname]").forEach(el => { const show = (!q || el.dataset.cname.includes(q)) && (!k || el.dataset.ccls === k); el.style.display = show ? "" : "none"; if (show && el.dataset.copen) n++; });
    const no = document.getElementById("cnone"); if (no) no.style.display = n ? "none" : ""; };
  const cqi = document.getElementById("cq"); if (cqi) cqi.oninput = () => { ui.cq = cqi.value; cflt(); };
  const ccs = document.getElementById("ccls"); if (ccs) ccs.onchange = () => { ui.ccls = ccs.value; cflt(); };
  cflt();
  pane.querySelectorAll("[data-copen]").forEach(b => b.onclick = () => { const id = b.dataset.copen;
    if (INC) { const el = pane.querySelector(`.card[data-card="${id}"]`); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    ui.copen.has(id) ? ui.copen.delete(id) : ui.copen.add(id); cardsPane().then(() => { const el = document.querySelector(`.card[data-card="${id}"]`); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }); });
  pane.querySelectorAll("[data-cv]").forEach(b => b.onclick = () => { ui.cview = b.dataset.cv; cardsPane(); });
  pane.querySelectorAll("[data-cprint]").forEach(b => b.onclick = () => printCards([cards.find(x => x.id === b.dataset.cprint)], d));
  const cpa = document.getElementById("cprintall"); if (cpa) cpa.onclick = () => { const ids = [...pane.querySelectorAll("[data-copen]")].filter(el => el.style.display !== "none").map(el => el.dataset.copen);
    if (!ids.length) return toast("No cards to print."); printCards(ids.map(id => cards.find(x => x.id === id)).filter(Boolean), d); };
  pane.querySelectorAll("[data-cclose]").forEach(b => b.onclick = () => { ui.copen.delete(b.dataset.cclose); cardsPane(); });
  document.getElementById("cday").onchange = e => { ui.cday = e.target.value || ymd(new Date()); cardsPane(); };
  pane.querySelectorAll("[data-file]").forEach(b => b.onclick = () => openFile(b.dataset.file));
  pane.querySelectorAll("[data-sc]").forEach(b => b.onclick = async () => { const [cid, se, ti, v] = b.dataset.sc.split("|"), c = cards.find(x => x.id === cid);
    const { error } = await sb.from("bh_card_scores").upsert({ card_id: cid, day: d, session: se, target_idx: +ti, score: +v, school_id: String(school.id), student_id: c.student_id, by_user: me.id }, { onConflict: "card_id,day,session,target_idx" });
    if (error) return toast(error.message);
    const i = cScores.findIndex(x => x.card_id === cid && x.day === d && x.session === se && x.target_idx === +ti); const row = { card_id: cid, day: d, session: se, target_idx: +ti, score: +v }; i >= 0 ? cScores[i] = row : cScores.push(row);
    const p = dayPct(c, d), dr = cDays.find(x => x.card_id === cid && x.day === d) || {}, star = p.done && p.pct >= c.goal;
    if (star !== !!dr.star) { await sb.from("bh_card_days").upsert({ card_id: cid, day: d, school_id: String(school.id), student_id: c.student_id, star, comment: dr.comment || null }, { onConflict: "card_id,day" });
      if (star && c.merit_on_star) { const s = stuOf(c.student_id); await sb.from("behaviour_events").insert({ school_id: school.id, student_id: s.id, class_id: s.class_id, kind: "merit", category: "Star day", points: 1, happened_on: d, logged_by: me.id }); if (typeof party === "function") party("Star day", 1, 1); } }
    await cardsLoad(); cardsPane(); });
  pane.querySelectorAll("[data-cms]").forEach(b => b.onclick = async () => { const c = cards.find(x => x.id === b.dataset.cms), dr = cDays.find(x => x.card_id === c.id && x.day === d) || {};
    const { error } = await sb.from("bh_card_days").upsert({ card_id: c.id, day: d, school_id: String(school.id), student_id: c.student_id, comment: pane.querySelector(`[data-cm="${c.id}"]`).value.trim() || null, star: dr.star || false }, { onConflict: "card_id,day" });
    if (error) return toast(error.message); toast("Comment saved: parents will see it"); });
}
