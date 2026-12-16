/* ===== Nestopia notifications =====
   One list of "Waiting for you" items for the signed-in person. The Overview shows them as notes, and every
   staff page shows them behind the bell in the header, with the number in red. */
(function () {
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // all the checks, each placing its items with placeNote(element)
  function checks(sb, placeNote, BELL){
    // Absence notes from parents waiting to be checked
    async function absenceNoteReminder(p, school){
      try { const { data, error } = await sb.from("att_parent_notes").select("id").eq("school_id", String(school.id)).eq("status", "pending"); if (error || !data || !data.length) return;
        const b = document.createElement("div"); b.innerHTML = `<p style="margin:0;font-weight:700">${data.length} absence note${data.length === 1 ? "" : "s"} from parents to check.</p><p style="margin:8px 0 0"><a class="btn" href="attendance.html#today">Open Attendance</a></p>`; placeNote(b); } catch (_) {}
    }
    // Staff surveys to take
    async function surveyReminder(p, school){
      try { if (!(school.modules || []).includes("wellbeing")) return;
        if (!BELL) try { const { data: op } = await sb.rpc("wb_run_schedule"); (op || []).forEach(o => { if (o.email && window.nestMail) nestMail("survey", o.id); }); } catch (_) {}
        const { data, error } = await sb.rpc("wb_my_staff_surveys"); if (error || !data || !data.length) return;
        const b = document.createElement("div"); b.innerHTML = `<p style="margin:0;font-weight:700">${esc(data[0].title)}: a short, anonymous staff survey.</p><p style="margin:8px 0 0"><a class="btn" href="wellbeing.html#surveys">Take the survey</a></p>`; placeNote(b); } catch (_) {}
    }
    // Meeting requests from parents waiting for times
    async function meetingReminder(p, school){
      try { const lead = ["school_lead", "coordinator", "admin"].includes(p.role); const { data, error } = await sb.from("pm_meetings").select("teacher_id").eq("school_id", String(school.id)).eq("status", "requested"); if (error || !data) return;
        const n = data.filter(x => x.teacher_id === p.id || (!x.teacher_id && lead)).length; if (!n) return;
        const b = document.createElement("div"); b.innerHTML = `<p style="margin:0;font-weight:700">${n} meeting request${n === 1 ? "" : "s"} from parents: please offer some times.</p><p style="margin:8px 0 0"><a class="btn" href="messages.html#meet">Open meeting requests</a></p>`; placeNote(b); } catch (_) {}
    }
    // Parent messages waiting for a reply
    async function messagesReminder(p, school){
      try {
        const lead = ["school_lead", "coordinator", "admin"].includes(p.role);
        let r = await sb.from("pm_threads").select("teacher_id,staff_unread,to_lead").eq("school_id", school.id).gt("staff_unread", 0);
        if (r.error) r = await sb.from("pm_threads").select("teacher_id,staff_unread").eq("school_id", school.id).gt("staff_unread", 0);
        const { data, error } = r; if (error || !data) return;
        const n = data.filter(t => !t.to_lead && (t.teacher_id === p.id || (!t.teacher_id && lead))).length; if (!n) return;
        const b = document.createElement("div");
        b.innerHTML = `<p style="margin:0;font-weight:700">${n} parent message${n === 1 ? "" : "s"} waiting for a reply.</p><p style="margin:8px 0 0"><a class="btn" href="messages.html">Open Messages</a></p>`;
        placeNote(b);
      } catch (_) {}
    }
    // Principal's inbox: new messages for the principal and vice principal, and replies from them for staff
    async function leadMsgReminder(p, school){
      try {
        const head = ["school_lead", "admin"].includes(p.role) || ["principal", "vice_principal"].includes(p.job);
        if (head) { try { const mq = await sb.from("lead_meetings").select("id").eq("staff_id", p.id).eq("status", "offered"); if (!mq.error && mq.data && mq.data.length) { const el = document.createElement("div"); el.innerHTML = `<p style="margin:0;font-weight:700">You’ve been asked to a meeting. Please choose a time.</p><p style="margin:8px 0 0"><a class="btn" href="messages.html#meet">Choose a time</a></p>`; placeNote(el); } } catch (_) {} }
        if (head) {
          const [a, b] = await Promise.all([sb.from("pm_threads").select("id").eq("school_id", school.id).eq("to_lead", true).gt("staff_unread", 0), sb.from("lead_threads").select("id").eq("school_id", school.id).gt("lead_unread", 0)]);
          const np = a.error ? 0 : (a.data || []).length, ns = b.error ? 0 : (b.data || []).length; if (!np && !ns) return;
          const bits = [np ? `${np} from parent${np === 1 ? "" : "s"}` : "", ns ? `${ns} from staff` : ""].filter(Boolean).join(" and ");
          const el = document.createElement("div"); el.innerHTML = `<p style="margin:0;font-weight:700">New in the Principal’s inbox: ${bits}.</p><p style="margin:8px 0 0"><a class="btn" href="messages.html#lead">Open the Principal’s inbox</a></p>`; placeNote(el);
        } else {
          try { const mq = await sb.from("lead_meetings").select("id").eq("staff_id", p.id).eq("status", "offered"); if (!mq.error && mq.data && mq.data.length) { const el = document.createElement("div"); el.innerHTML = `<p style="margin:0;font-weight:700">You’ve been asked to a meeting. Please choose a time.</p><p style="margin:8px 0 0"><a class="btn" href="messages.html#meet">Choose a time</a></p>`; placeNote(el); } } catch (_) {}
          const { data, error } = await sb.from("lead_threads").select("id").eq("staff_id", p.id).gt("staff_unread", 0); if (error || !data || !data.length) return;
          const el = document.createElement("div"); el.innerHTML = `<p style="margin:0;font-weight:700">The principal replied to your message${data.length === 1 ? "" : "s"} (${data.length}).</p><p style="margin:8px 0 0"><a class="btn" href="messages.html#tolead">Read the reply</a></p>`; placeNote(el);
        }
      } catch (_) {}
    }
    // Behaviour: open high-level incidents for leaders
    async function behaviourReminder(p, school){
      try {
        if (!["school_lead", "coordinator", "admin"].includes(p.role) && !p.wellbeing_team && !p.inclusion_head) return;
        const { data, error } = await sb.from("behaviour_events").select("id").eq("school_id", school.id).eq("kind", "incident").eq("level", "high").eq("status", "open");
        if (error || !data || !data.length) return;
        const b = document.createElement("div");
        b.innerHTML = `<p style="margin:0;font-weight:700">⚠️ Behaviour: ${data.length} high-level incident${data.length === 1 ? " needs" : "s need"} following up.</p><p style="margin:8px 0 0"><a class="btn" href="behaviour.html">See incidents</a></p>`;
        placeNote(b);
      } catch (_) {}
    }
    // Wellbeing: students who asked to talk today and haven't been followed up yet
    async function wellbeingReminder(p, school){
      try {
        if (!(school.modules || []).includes("wellbeing")) return;
        const d = new Date(), t = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        // new concerns: safeguarding ones are only visible to the safeguarding lead(s), so each person sees only their own count
        try {
          const { data: cs } = await sb.from("wellbeing_concerns").select("safeguarding,urgent").eq("school_id", school.id).eq("status", "new");
          if (cs && cs.length) {
            const sg = cs.filter(c => c.safeguarding).length, other = cs.length - sg, urg = cs.filter(c => c.urgent).length;
            const b2 = document.createElement("div"); b2.className = "panel"; b2.style.cssText = "margin-bottom:16px;border-left:5px solid " + (sg || urg ? "#B4473A" : "#A86C12");
            b2.innerHTML = `<p style="margin:0;font-weight:700">Wellbeing: ${[sg ? `${sg} new safeguarding concern${sg === 1 ? "" : "s"}` : "", other ? `${other} new concern${other === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ")}${urg ? ` (${urg} urgent)` : ""}.</p><p style="margin:8px 0 0"><a class="btn" href="wellbeing.html">Open Wellbeing</a></p>`;
            placeNote(b2);
          }
        } catch (_) {}
        const { data, error } = await sb.from("wellbeing_checkins").select("id").eq("school_id", school.id).eq("day", t).eq("talk", true).is("followed_up_at", null);
        if (error || !data || !data.length) return;
        const b = document.createElement("div"); b.className = "panel"; b.style.cssText = "margin-bottom:16px;border-left:5px solid #B4473A";
        b.innerHTML = `<p style="margin:0;font-weight:700">Wellbeing: ${data.length} student${data.length === 1 ? " has" : "s have"} asked to talk to someone today.</p><p style="margin:8px 0 0"><a class="btn" href="wellbeing.html">See who</a></p>`;
        placeNote(b);
      } catch (_) {}
    }

    // Inclusion team: plan reviews that are overdue or due in the next 14 days
    async function inclusionReminder(p, school){
      try {
        if (!(school.modules || []).includes("inclusion")) return;
        // referral tasks for everyone (teachers, team members, the inclusion head)
        try {
          const head = ["school_lead", "admin"].includes(p.role) || p.inclusion_head;
          const [{ data: rf }, { data: ev }] = await Promise.all([sb.from("inclusion_referrals").select("status,teacher_id,assigned_to").eq("school_id", school.id).not("status", "in", "(closed,declined)"),
            sb.from("inclusion_events").select("status,teacher_id,staff_id,proposed_by").eq("school_id", school.id).in("status", ["proposed", "reschedule"])]);
          let n = 0;
          (rf || []).forEach(r => { if (head && ["submitted", "observed"].includes(r.status)) n++; if (r.assigned_to === p.id && r.status === "assigned") n++; if (r.teacher_id === p.id && r.status === "more_info") n++; });
          (ev || []).forEach(e => { if (e.teacher_id === p.id && e.status === "proposed" && e.proposed_by !== p.id) n++; if (e.staff_id === p.id && e.status === "reschedule") n++; });
          if (n) {
            const b = document.createElement("div"); b.className = "panel"; b.style.cssText = "margin-bottom:16px;border-left:5px solid #A86C12";
            b.innerHTML = `<p style="margin:0;font-weight:700">Inclusion referrals: ${n} thing${n === 1 ? "" : "s"} waiting for you.</p><p style="margin:8px 0 0"><a class="btn" href="inclusion.html">Open Inclusion</a></p>`;
            placeNote(b);
          }
        } catch (_) {}
        if (!(["school_lead", "coordinator", "admin"].includes(p.role) || p.inclusion_lead || p.inclusion_head)) return;
        const soon = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);
        const { data, error } = await sb.from("inclusion_plans").select("review_date").eq("school_id", school.id).eq("status", "active").lte("review_date", soon);
        if (error || !data || !data.length) return;
        const late = data.filter(x => x.review_date < today).length, due = data.length - late;
        const box = document.createElement("div");
        box.className = "panel"; box.style.cssText = "margin-bottom:16px;border-left:5px solid " + (late ? "#B4473A" : "#A86C12");
        box.innerHTML = `<p style="margin:0;font-weight:700">Inclusion: ${late ? `<span style="color:#B4473A">${late} plan review${late === 1 ? " is" : "s are"} overdue</span>` : ""}${late && due ? " and " : ""}${due ? `${due} ${due === 1 ? "is" : "are"} due in the next 2 weeks` : ""}.</p>
          <p style="margin:8px 0 0"><a class="btn" href="inclusion.html#reviews">See reviews due</a></p>`;
        placeNote(box);
      } catch (_) {}
    }


    return { absenceNoteReminder, surveyReminder, meetingReminder, messagesReminder, leadMsgReminder, behaviourReminder, wellbeingReminder, inclusionReminder };
  }
  async function run(sb, p, school, placeNote, BELL){
    const C = checks(sb, placeNote, BELL);
    if (!window.NestWaiting) await new Promise(ok => { const s = document.createElement("script"); s.src = "/waiting.js?v=9"; s.onload = ok; s.onerror = ok; document.head.appendChild(s); });
    await Promise.all([C.inclusionReminder(p, school), C.wellbeingReminder(p, school), C.behaviourReminder(p, school), C.messagesReminder(p, school), C.leadMsgReminder(p, school), C.surveyReminder(p, school), C.absenceNoteReminder(p, school), C.meetingReminder(p, school),
      window.NestWaiting ? NestWaiting.waitingReminders(sb, p, school, placeNote).catch(() => {}) : null].map(x => x && x.catch ? x.catch(() => {}) : x));
  }

  /* ----- the bell ----- */
  const CSS = `.nbell{position:relative;font:inherit;border:1px solid var(--line,#e5e0ea);background:var(--card,#fff);border-radius:999px;width:40px;height:40px;display:inline-grid;place-items:center;cursor:pointer;margin-inline-end:8px;font-size:18px}
  .nbell .nb{position:absolute;top:-4px;inset-inline-end:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#D23B2F;color:#fff;font-size:12px;font-weight:800;line-height:20px;text-align:center}
  .npanel{position:fixed;top:64px;inset-inline-end:16px;width:min(420px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:var(--card,#fff);border:1px solid var(--line,#e5e0ea);border-radius:16px;box-shadow:0 14px 40px rgba(40,20,60,.18);padding:14px;z-index:1000}
  .npanel h3{margin:0 0 8px;font-size:17px}.npanel .ni{border-top:1px solid var(--line,#e5e0ea);padding:10px 0}.npanel .ni:first-of-type{border-top:0}
  .npanel .ni p{margin:0 0 6px}.npanel .ni .btn{font-size:14px;padding:6px 12px}.npanel .ni *{border-left:0!important;margin-bottom:0!important}`;
  // each page makes its own Supabase client called sb
  const SB = () => { try { return typeof sb !== "undefined" ? sb : null; } catch (_) { return null; } };
  let items = [], bellBtn = null, panel = null, busy = false;
  const keyOf = el => (el.textContent || "").replace(/\s+/g, " ").trim();
  async function refresh(){
    if (busy) return; busy = true;
    try {
      const sb = window.sb || (typeof window.sbGlobal !== "undefined" ? window.sbGlobal : null) || SB();
      if (!sb) return;
      const { data: { session } } = await sb.auth.getSession(); if (!session) return;
      const { data: p } = await sb.from("profiles").select("*").eq("id", session.user.id).single(); if (!p || !p.school_id) return;
      const { data: school } = await sb.from("schools").select("*").eq("id", p.school_id).single(); if (!school) return;
      const got = [], seen = new Set();
      await run(sb, p, school, el => { const k = keyOf(el); if (!k || seen.has(k)) return; seen.add(k); got.push(el); }, true);
      items = got; draw();
    } catch (_) {} finally { busy = false; }
  }
  function draw(){
    if (!bellBtn) return; const n = items.length;
    bellBtn.innerHTML = `<span aria-hidden="true">🔔</span>${n ? `<span class="nb">${n > 99 ? "99+" : n}</span>` : ""}`;
    bellBtn.setAttribute("aria-label", n ? `Notifications: ${n}` : "Notifications: none");
    if (panel) fill();
  }
  function fill(){
    panel.innerHTML = `<h3>Notifications</h3>${items.length ? "" : '<p class="note" style="margin:0">Nothing waiting for you. You’re all caught up!</p>'}`;
    items.forEach(el => { const w = document.createElement("div"); w.className = "ni"; const c = el.cloneNode(true); c.removeAttribute("style"); c.className = ""; w.append(c); panel.append(w); });
  }
  function toggle(){
    if (panel) { panel.remove(); panel = null; return; }
    panel = document.createElement("div"); panel.className = "npanel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Notifications"); document.body.append(panel); fill();
    setTimeout(() => document.addEventListener("click", function off(e){ if (panel && !panel.contains(e.target) && e.target !== bellBtn && !bellBtn.contains(e.target)) { panel.remove(); panel = null; document.removeEventListener("click", off); } }), 0);
  }
  function addBell(){
    const hdr = document.querySelector("header"); if (!hdr || hdr.querySelector(".nbell")) return;
    if (!document.getElementById("nbellcss")) { const st = document.createElement("style"); st.id = "nbellcss"; st.textContent = CSS; document.head.append(st); }
    bellBtn = document.createElement("button"); bellBtn.type = "button"; bellBtn.className = "nbell"; bellBtn.onclick = toggle;
    const right = hdr.querySelector(".who") || hdr.lastElementChild; if (right) right.insertBefore(bellBtn, right.firstChild); else hdr.appendChild(bellBtn);
    draw(); refresh();
  }
  let started = false;
  function start(){ if (started) return; started = true; addBell(); setInterval(refresh, 120e3);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    new MutationObserver(() => { const h = document.querySelector("header"); if (h && !h.querySelector(".nbell")) { addBell(); } }).observe(document.body, { childList: true, subtree: true }); }
  window.NestNotify = { run, start, refresh };
})();
