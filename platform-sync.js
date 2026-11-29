/* Nestopia → ThinkNest platforms (Maths Quest, Science Quest, Nestory)
   Nestopia is where children are added. This sends every child (student number, first name, last name,
   class, grade) to the platforms the school is linked to. Each platform adds, updates or matches children,
   so codes and progress are kept. Used by Admissions (automatically) and by the ThinkNest platforms page. */
(function () {
  const QAPI = { url: "https://xpbkdnkfufkahaszfycd.supabase.co", key: "sb_publishable_QIAV_9tLUBbDCu7FHqaTEw_zYQ0teEG" };
  const NAPI = { url: "https://zmncqutjtgwxlvrdgwiq.supabase.co", key: "sb_publishable_blNQT3mGUzNadaRARkRpew_dq-tmD4J" };
  const PLATS = {
    maths_quest:   { ic: "🧮", name: "Maths Quest",   fn: "nest_mq_sync", api: QAPI, open: "https://school-mathquest.com/teacher.html", grades: "KG2 to Grade 5" },
    science_quest: { ic: "🔬", name: "Science Quest", fn: "nest_sq_sync", api: QAPI, open: "https://science.thinknest.education/teacher.html", grades: "KG2 to Grade 5" },
    nestory:       { ic: "📚", name: "Nestory",       fn: "nest_ns_sync", api: NAPI, open: "https://nestory.thinknest.education/app.html", grades: "Pre-K to Grade 5" }
  };
  /* grade name → level: Pre-K -2, KG1 -1, KG2 0, Grade 1 … Grade 5 (Year N = Grade N-1) */
  function levelOf(name) {
    const s = String(name || "").toLowerCase().replace(/[\s\-_.]/g, ""); let m;
    if (/^(prek|prekg|fs1|nursery|pk)$/.test(s)) return -2;
    if (/^(kg1|fs2)$/.test(s)) return -1;
    if (/^(kg2|kg|reception)$/.test(s)) return 0;
    if ((m = s.match(/^(grade|gr|g)(\d+)$/))) return +m[2];
    if ((m = s.match(/^(year|yr|y)(\d+)$/))) return +m[2] - 1;
    return null;
  }
  async function fetchAll(q) { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await q().range(f, f + 999); if (error) throw error; out.push(...data); if (data.length < 1000) break; } return out; }

  async function collect(sb, schoolId) {
    const set = await sb.from("school_setups").select("year,config").eq("school_id", schoolId).order("updated_at", { ascending: false }).limit(1);
    const year = set.data && set.data[0] ? set.data[0].year : null, grades = (set.data && set.data[0] && set.data[0].config.grades) || [];
    let cq = sb.from("classes").select("id,name,grade_id").eq("school_id", schoolId); if (year) cq = cq.eq("year", year);
    const classes = (await cq).data || [];
    const studs = await fetchAll(() => sb.from("students").select("id,full_name,first_name,last_name,student_number,class_id").eq("school_id", schoolId).eq("archived", false).order("full_name"));
    const ct = classes.length ? ((await sb.from("class_teachers").select("class_id,teacher_id").in("class_id", classes.map(c => c.id))).data || []) : [];
    const tids = [...new Set(ct.map(x => x.teacher_id))];
    const profs = tids.length ? ((await sb.from("profiles").select("id,email").in("id", tids)).data || []) : [];
    const mail = Object.fromEntries(profs.map(x => [x.id, (x.email || "").toLowerCase()]));
    const byClass = {}; ct.forEach(x => { if (mail[x.teacher_id]) (byClass[x.class_id] = byClass[x.class_id] || new Set()).add(mail[x.teacher_id]); });
    const gName = id => (grades.find(g => g.id === id) || {}).name || "";
    const kids = [], nonum = [], nograde = [];
    studs.forEach(st => {
      const c = classes.find(x => String(x.id) === String(st.class_id)); if (!c) return;
      const parts = String(st.full_name || "").trim().split(/\s+/);
      const first = (st.first_name || parts[0] || "").trim(), last = (st.first_name ? st.last_name : parts.slice(1).join(" ")) || "";
      const lv = levelOf(gName(c.grade_id));
      if (!String(st.student_number || "").trim()) { nonum.push(`${st.full_name} (${c.name})`); return; }
      if (lv === null) { nograde.push(`${st.full_name} (${c.name}, ${gName(c.grade_id) || "no grade"})`); return; }
      kids.push({ ref: String(st.student_number).trim(), first, last, cls: c.name, level: lv, teachers: [...(byClass[c.id] || [])] });
    });
    const pl = (await sb.from("platform_links").select("platform,token,enabled").eq("school_id", String(schoolId))).data || [];
    const links = {}; pl.forEach(x => { if (x.enabled && x.token && PLATS[x.platform]) links[x.platform] = x.token; });
    return { kids, nonum, nograde, links };
  }

  async function push(id, kids, token) {
    const P = PLATS[id];
    const r = await fetch(`${P.api.url}/rest/v1/rpc/${P.fn}`, { method: "POST", headers: { apikey: P.api.key, Authorization: "Bearer " + P.api.key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: token, p_kids: kids }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error((j && j.message) || `${P.name} couldn’t be reached.`);
    if (j && j.error) throw new Error(j.error === "key" ? `The link to ${P.name} needs setting up again.` : j.error === "noteacher" ? `${P.name} has no teacher account for your school yet. Add one teacher there first.` : `${P.name} said: ${j.error}`);
    return j;
  }

  async function run(sb, schoolId) {
    const c = await collect(sb, schoolId), results = {};
    for (const id of Object.keys(c.links)) { try { results[id] = await push(id, c.kids, c.links[id]); } catch (e) { results[id] = { fail: e.message || String(e) }; } }
    return { collect: c, results };
  }

  /* After a change: wait a moment (several changes in a row are sent once), then update every linked platform. */
  let timer = null;
  function soon(sb, schoolId, notify) {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const r = await run(sb, schoolId), ids = Object.keys(r.results); if (!ids.length || !notify) return;
        const bad = ids.filter(k => r.results[k].fail), chk = ids.reduce((n, k) => n + ((r.results[k].check || []).length), 0);
        notify(bad.length ? `Couldn’t update ${bad.map(k => PLATS[k].name).join(", ")}. Use Sync now on the ThinkNest platforms page.`
          : `${ids.map(k => PLATS[k].name).join(", ")} updated ✓${chk ? ` · ${chk} to check on the ThinkNest platforms page` : ""}`);
      } catch (_) { notify && notify("The platforms couldn’t be updated just now. Use Sync now on the ThinkNest platforms page."); }
    }, 800);
  }

  window.NestSync = { PLATS, levelOf, collect, push, run, soon };
})();
