"use strict";
{
const $ = s => document.querySelector(s);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
const linkTo = (u, text) => safeUrl(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "";
const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const ago = n => { const d = new Date(); d.setDate(d.getDate()-n); return iso(d); };
const day = s => { const [y,m,d] = s.split("-").map(Number); return new Date(y, m-1, d); };
const nice = s => s ? day(s).toLocaleDateString(undefined, {month:"short", day:"numeric"}) : "";
const daysSince = s => Math.round((day(iso(new Date())) - day(s)) / 864e5);
const norm = s => (s || "").toLowerCase().replace(/\b(inc|llc|ltd|corp|co)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
const STATUS = ["Saved","Applied","Interviewing","Offer","Rejected","Withdrawn"];
const PAGES = {dashboard:"Dashboard", tracker:"Job tracker", contacts:"Contacts", networking:"Networking", finder:"Job finder", agents:"Agents"};
const OWNER_TABLES = ["job_private","contacts","connections","finds","suggestions","agent_log","preferences","share"];

const cfg = window.JOB_HUB_CONFIG || {};
const demo = !cfg.supabaseUrl;
let shared = false, role = null, sb = null, S = {}, filter = {q:"", status:"", known:false};

/* ---------- Sample data ---------- */
const uid = () => crypto.randomUUID();
function sample() {
  const j = (company, role, status, location, n, source) => ({id:uid(), company, role, status, location, applied_on: n == null ? null : ago(n), url:"https://example.com/job", source, needs_details:false});
  const jobs = [
    j("Northwind Labs","Product Manager","Interviewing","New York, NY",19,"Gmail"),
    j("Northwind Labs","Growth Associate","Applied","Remote",6,"Gmail"),
    j("Harbor Health","Operations Analyst","Applied","Boston, MA",23,"Gmail"),
    j("Kestrel Robotics","Program Manager","Rejected","Austin, TX",34,"Manual"),
    j("Kestrel Robotics","Chief of Staff","Applied","Austin, TX",3,"Job finder"),
    j("Brightloom","Strategy Associate","Offer","New York, NY",41,"Gmail"),
    j("Fathom Energy","Business Analyst","Applied","Remote",12,"Gmail"),
    j("Juniper & Pine","Marketing Manager","Saved","Chicago, IL",null,"Manual")];
  return {jobs,
    job_private: jobs.map((x,i) => ({job_id:x.id, salary:["$115k–$130k","$85k","$78k–$90k","$120k","$140k","$98k","","$95k"][i], contact_name:i===0?"Dana Reyes":"", contact_email:i===0?"dana@example.com":"", notes:i===0?"Second round is a case study.":"", description:""})),
    contacts: [
      {id:uid(), company:"Northwind Labs", name:"Dana Reyes", role:"Recruiter", applying_role:"Product Manager", email:"dana@example.com", phone:"555-0142", linkedin:"", notes:""},
      {id:uid(), company:"Harbor Health", name:"Miles Okafor", role:"Head of Operations", applying_role:"Operations Analyst", email:"miles@example.com", phone:"", linkedin:"", notes:""}],
    connections: [
      {id:uid(), name:"Priya Shah", company:"Fathom Energy", position:"Talent Partner", url:"", connected_on:"12 Mar 2024"},
      {id:uid(), name:"Leo Martin", company:"Harbor Health", position:"Data Analyst", url:"", connected_on:"02 Sep 2023"},
      {id:uid(), name:"Ana Costa", company:"Orchard Pay", position:"Operations Lead", url:"", connected_on:"18 Jan 2022"}],
    finds: [
      {id:uid(), company:"Lumen Freight", role:"Associate Product Manager", location:"New York, NY", salary:"$105k–$125k", url:"https://example.com/a", source:"a16z", score:88, reason:"Matches your target role and city.", state:"new", found_on:ago(0)},
      {id:uid(), company:"Orchard Pay", role:"Strategy & Operations Analyst", location:"Remote", salary:"", url:"https://example.com/b", source:"Greenhouse", score:74, reason:"Good role fit. No salary listed.", state:"new", found_on:ago(1)}],
    suggestions: [
      {id:uid(), kind:"status", job_id:jobs[6].id, new_status:"Interviewing", reason:"Fathom Energy emailed to schedule a first call.", state:"new"},
      {id:uid(), kind:"network", person:"Priya Shah", person_role:"Talent Partner", company:"Fathom Energy", linkedin:"", reason:"She recruits at a company where you have an open application.", draft:"Hi Priya, I recently applied for the Business Analyst role at Fathom Energy. Would you be open to a quick chat about the team?", state:"new"}],
    share: [],
    agent_log: [{id:uid(), agent:"Job Scout", summary:"Checked 3 sources. Added 2 new matches.", at:new Date().toISOString()}],
    preferences: [{id:1, roles:"Product manager, strategy and operations", locations:"New York, Remote", level:"Early career", min_salary:"80000", avoid:"", companies:"", pause_scout:false, pause_inbox:false, pause_network:false}]};
}

/* ---------- Data: same calls for sample and live ---------- */
const KEY = {job_private:"job_id"};
async function run(q) { const {data, error} = await q; if (error) throw error; return data; }
const db = {
  async list(t) {
    if (demo) return S[t] || [];
    const all = [], key = KEY[t] || "id";
    for (let from = 0;; from += 1000) {
      const page = await run(sb.from(t).select("*").order(key).range(from, from+999));
      all.push(...page); if (page.length < 1000) return all;
    }
  },
  async insert(t, rows) {
    rows = [].concat(rows);
    const made = demo ? rows.map(r => ({...(KEY[t] ? {} : {id:uid()}), ...r})) : [];
    if (demo && t === "jobs") for (const r of made) if (!r.needs_details && S.jobs.some(x => !x.needs_details && same(x, r))) throw {code:"23505"};
    if (!demo) for (let i = 0; i < rows.length; i += 500) made.push(...await run(sb.from(t).insert(rows.slice(i, i+500)).select()));
    S[t].push(...made); return made;
  },
  async update(t, id, patch) {
    const key = KEY[t] || "id";
    if (!demo) { const d = await run(sb.from(t).update(patch).eq(key, id).select()); if (!d.length) throw new Error("Nothing was changed."); }
    const row = S[t].find(r => r[key] === id);
    // Contacts follow a renamed job. The live database does the same in a trigger.
    const follow = t === "jobs" && S.contacts && ("company" in patch || "role" in patch) && !S.jobs.some(x => x !== row && same(x, row)) ? contactsFor(row) : [];
    Object.assign(row, patch);
    for (const c of follow) Object.assign(c, {company:row.company, applying_role:row.role});
  },
  async savePrivate(row) {
    if (!demo) await run(sb.from("job_private").upsert(row));
    const old = S.job_private.find(r => r.job_id === row.job_id);
    old ? Object.assign(old, row) : S.job_private.push(row);
  },
  async remove(t, id) {
    if (!demo) await run(sb.from(t).delete().eq("id", id));
    S[t] = S[t].filter(r => r.id !== id);
    if (t === "jobs") { S.job_private = S.job_private.filter(r => r.job_id !== id); S.suggestions = S.suggestions.filter(r => r.job_id !== id); }
  },
  async clear(t) { if (!demo) await run(sb.from(t).delete().not("id", "is", null)); S[t] = []; }
};
// Shared key: company + role in jobs, company + applying_role in contacts.
const keyOf = (company, role) => role ? `${company || ""}\n${role}`.toLowerCase().split("\n").map(x => x.trim()).join("\n") : "";
const same = (a, b) => keyOf(a.company, a.role) === keyOf(b.company, b.role);
const contactsFor = j => S.contacts.filter(c => c.applying_role && keyOf(c.company, c.applying_role) === keyOf(j.company, j.role));
const priv = id => S.job_private?.find(p => p.job_id === id) || {};
const fresh = (t, kind) => S[t].filter(r => r.state === "new" && (!kind || r.kind === kind));

let toastTimer;
function toast(m) { const t = $("#toast"); t.textContent = m; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 5000); }
function fail(e) { console.error(e); toast(e?.code === "23505" ? "That job is already in your tracker." : "That didn't save. " + (e?.message || "Check your connection and try again.")); }

/* ---------- Who to reach out to ---------- */
// Built from your own contacts, LinkedIn connections and the contact saved on a job. Owner only.
const OPEN = ["Interviewing","Applied","Saved","Offer"];
const HIRING = /recruit|talent|sourcer|sourcing|hiring|human resources|\bhr\b/i;
const GENERIC = new Set("senior junior lead manager associate analyst director head chief staff intern assistant specialist coordinator officer executive vice president with from team the and for".split(" "));
const words = s => new Set((s || "").toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !GENERIC.has(w)));
let byCompany = new Map();
function indexPeople() {
  byCompany = new Map();
  if (role !== "owner") return;
  const add = (company, p) => { const k = norm(company); if (!k) return; byCompany.has(k) || byCompany.set(k, []); byCompany.get(k).push(p); };
  for (const c of S.contacts) add(c.company, {name:c.name, title:c.role, email:c.email, phone:c.phone, link:c.linkedin, from:"contact", forKey:keyOf(c.company, c.applying_role)});
  for (const c of S.connections) add(c.company, {name:c.name, title:c.position, link:c.url, from:"connection"});
}
function peopleFor(job) {
  if (role !== "owner" || (job.status && !OPEN.includes(job.status))) return [];
  const found = new Map(), p = priv(job.id), posting = p.contact_name || p.contact_email;
  const mine = keyOf(job.company, job.role), add = x => { const k = (x.name || "").trim().toLowerCase(), old = found.get(k);
    if (!old) return found.set(k, {...x, contact:x.from === "contact", connection:x.from === "connection", named:x.from === "job", exact:!!x.forKey && x.forKey === mine});
    for (const f of ["title","email","phone","link"]) old[f] ||= x[f];
    old.exact ||= !!x.forKey && x.forKey === mine; old.contact ||= x.from === "contact"; old.connection ||= x.from === "connection"; };
  if (posting) add({name:posting, email:p.contact_email, from:"job"});
  for (const x of byCompany.get(norm(job.company)) || []) add(x);
  const want = words(job.role);
  return [...found.values()].map(x => {
    const hiring = HIRING.test(x.title || ""), near = [...words(x.title)].some(w => want.has(w));
    const why = [x.exact && "Your contact for this role", x.named && "Named as the contact for this job", hiring && "Works in hiring", near && "Does similar work to this role",
      x.contact && !x.exact && "In your contacts", x.connection && "LinkedIn connection"].filter(Boolean);
    return {...x, why, score:(x.exact ? 200 : 0) + (x.named ? 100 : 0) + (hiring ? 40 : 0) + (near ? 20 : 0) + (x.contact ? 10 : 0) + (x.connection ? 5 : 0)};
  }).sort((a,b) => b.score - a.score || a.name.localeCompare(b.name));
}
function draftFor(x, job) {
  const tip = S.suggestions.find(t => t.kind === "network" && t.state !== "dismissed" && t.draft && norm(t.company) === norm(job.company) && (t.person || "").toLowerCase() === x.name.toLowerCase());
  if (tip) return tip.draft;
  const first = x.name.includes("@") ? "there" : x.name.split(" ")[0], at = `the ${job.role} role at ${job.company}`;
  const open = {Applied:`I recently applied for ${at}`, Interviewing:`I'm interviewing for ${at}`, Offer:`I have an offer for ${at}`}[job.status] || `I'm interested in ${at}`;
  return `Hi ${first}, ${open}. Would you be open to a quick chat about the team and what it's like to work there?`;
}
// The dashboard's joined columns: contacts whose company + role match this job.
function contactCells(job) {
  const who = peopleFor(job), linked = contactsFor(job).map(c => ({name:c.name, title:c.role}));
  for (const x of who) if (x.named && !linked.some(l => l.name.trim().toLowerCase() === x.name.trim().toLowerCase())) linked.push(x);
  const btn = (text, soft) => `<button class="link" data-act="people" data-id="${esc(job.id)}" aria-label="${soft ? "Suggested contact" : "Contact"} ${esc(text)} for ${esc(job.role)} at ${esc(job.company)}">${esc(text)}</button>`;
  if (linked.length) return `<td>${linked.map(l => `<div>${who.length ? btn(l.name) : esc(l.name)}</div>`).join("")}</td><td>${linked.map(l => `<div${who.length ? ' style="line-height:44px"' : ""}>${esc(l.title) || "–"}</div>`).join("")}</td>`;
  if (who.length) return `<td><span class="soft small">Suggested</span><br>${btn(who[0].name, true)}</td><td>${esc(who[0].title)}</td>`;
  return `<td><button class="link" data-act="contactFor" data-id="${esc(job.id)}" aria-label="Add a contact for ${esc(job.role)} at ${esc(job.company)}">Add</button></td><td></td>`;
}
function reachCell(job) {
  const who = peopleFor(job);
  return who.length ? `<button class="link" data-act="people" data-id="${esc(job.id)}" aria-label="People to contact about ${esc(job.role)} at ${esc(job.company)}">${esc(who[0].name)}${who.length > 1 ? ` +${who.length-1}` : ""}</button>` : "";
}
function reachList() {
  const list = S.jobs.map(j => ({j, who:peopleFor(j)})).filter(x => x.who.length)
    .sort((a,b) => OPEN.indexOf(a.j.status) - OPEN.indexOf(b.j.status) || b.who[0].score - a.who[0].score);
  if (!list.length) return `<p class="empty">Nobody yet. Add contacts or upload your LinkedIn connections, and matches for your open jobs show up here.</p>`;
  return `<div>${list.slice(0,6).map(({j, who}) => `<div class="item"><div class="row between"><div><b>${esc(who[0].name)}</b>${who[0].title ? ", " + esc(who[0].title) : ""}<br>For ${esc(j.role)} at ${esc(j.company)} (${esc(j.status)})<br><span class="soft">${esc(who[0].why.join(". "))}.</span></div><button data-act="people" data-id="${esc(j.id)}" aria-label="See who to contact about ${esc(j.role)} at ${esc(j.company)}">${who.length > 1 ? `See all ${who.length} people` : "See details"}</button></div></div>`).join("")}</div>${list.length > 6 ? `<p class="soft">${list.length-6} more open jobs have someone to contact. They're in the Reach out column below.</p>` : ""}`;
}
const jobOrFind = id => S.jobs.find(x => x.id === id) || S.finds.find(x => x.id === id);
function peopleDialog(id) {
  const job = jobOrFind(id), who = peopleFor(job);
  const d = $("#dlg");
  d.innerHTML = `<h2>Who to contact</h2><p class="soft">${esc(job.role)} at ${esc(job.company)}. Best person first.</p>${who.slice(0,10).map(x => `<div class="item"><div><b>${esc(x.name)}</b>${x.title ? ", " + esc(x.title) : ""} ${linkTo(x.link, "Profile")}</div><p class="soft">${esc(x.why.join(". "))}.</p>${x.email || x.phone ? `<p>${esc([x.email, x.phone].filter(Boolean).join(" · "))}</p>` : ""}<div class="draft">${esc(draftFor(x, job))}</div><div class="row"><button data-act="copyDraft">Copy message</button>${x.exact ? "" : `<button data-act="linkContact" data-id="${esc(id)}" data-name="${esc(x.name)}">Save as contact for this role</button>`}</div></div>`).join("")}${who.length > 10 ? `<p class="soft">Showing 10 of ${who.length}. The rest are on the Networking page.</p>` : ""}<div class="row"><button data-act="contactFor" data-id="${esc(id)}">Add someone else</button><button data-act="close">Close</button></div>`;
  if (!d.open) d.showModal();
}

/* ---------- Tables ---------- */
function trackerTable(jobs, full, joined) {
  const own = role === "owner";
  if (!jobs.length) return `<p class="empty">No jobs match. ${own ? "Use Add job to put one in." : ""}</p>`;
  const groups = new Map();
  for (const j of [...jobs].sort((a,b) => a.company.localeCompare(b.company) || (b.applied_on||"").localeCompare(a.applied_on||""))) {
    const k = norm(j.company) || j.company; groups.has(k) || groups.set(k, []); groups.get(k).push(j);
  }
  const cols = own ? (joined ? 9 : 8) : 5;
  return `<div class="scroll"><table><thead><tr><th class="role">Role</th><th>Status</th><th>Location</th><th>Applied</th>${own ? (joined ? "<th>Contact</th><th>Contact's role</th>" : "<th>Reach out</th>") + "<th>Salary</th>" : ""}<th>Posting</th>${own ? "<th>Edit</th>" : ""}</tr></thead><tbody>${
    [...groups.values()].map(g => `<tr class="co"><td colspan="${cols}">${esc(g[0].company)} <span class="soft small">${g.length} ${g.length === 1 ? "role" : "roles"}</span></td></tr>` +
      g.map(j => `<tr><td class="role">${esc(j.role)}${j.needs_details ? ' <span class="soft small">(details needed)</span>' : ""}</td>
        <td>${own && full ? `<select data-status="${esc(j.id)}" aria-label="Status for ${esc(j.role)}">${STATUS.map(s => `<option${s === j.status ? " selected" : ""}>${s}</option>`).join("")}</select>` : esc(j.status)}</td>
        <td>${esc(j.location)}</td><td>${esc(nice(j.applied_on))}</td>${own ? `${joined ? contactCells(j) : `<td>${reachCell(j)}</td>`}<td>${esc(priv(j.id).salary)}</td>` : ""}<td>${linkTo(j.url, "Open")}</td>
        ${own ? `<td><button class="link" data-act="job" data-id="${esc(j.id)}" aria-label="Edit ${esc(j.role)} at ${esc(j.company)}">Edit</button></td>` : ""}</tr>`).join("")).join("")}</tbody></table></div>`;
}
const isLinked = c => !!c.applying_role && S.jobs.some(j => keyOf(j.company, j.role) === keyOf(c.company, c.applying_role));
function contactTable(list) {
  if (!list.length) return `<p class="empty">No contacts yet.</p>`;
  return `<div class="scroll"><table><thead><tr><th>Company</th><th>Role I'm applying to</th><th>Contact</th><th>Their role</th><th>Email</th><th>Phone</th><th>LinkedIn connection</th><th>Edit</th></tr></thead><tbody>${
    [...list].sort((a,b) => a.company.localeCompare(b.company)).map(c => {
      const known = S.connections.filter(x => x.company && norm(x.company) === norm(c.company)).map(x => x.name);
      return `<tr><td><b>${esc(c.company)}</b></td><td>${esc(c.applying_role)}${isLinked(c) ? "" : `${c.applying_role ? "<br>" : ""}<span class="soft small">${c.applying_role ? "Not in your tracker" : "Not set"}</span>`}</td><td>${esc(c.name)}</td><td>${esc(c.role)}</td><td>${esc(c.email)}</td><td>${esc(c.phone)}</td><td>${linkTo(c.linkedin, "Profile")} ${known.length ? "You know " + esc(known.slice(0,2).join(", ")) + (known.length > 2 ? ` and ${known.length-2} more` : "") : ""}</td><td><button class="link" data-act="contact" data-id="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">Edit</button></td></tr>`; }).join("")}</tbody></table></div>`;
}

/* ---------- Pages ---------- */
const views = {
  dashboard() {
    const sent = S.jobs.filter(j => j.status !== "Saved"), heard = sent.filter(j => ["Interviewing","Offer","Rejected"].includes(j.status));
    const quiet = S.jobs.filter(j => j.status === "Applied" && j.applied_on && daysSince(j.applied_on) >= 14).sort((a,b) => a.applied_on.localeCompare(b.applied_on));
    const loose = role === "owner" ? S.contacts.filter(c => !isLinked(c)).length : 0;
    const monday = new Date(); monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
    const weeks = [...Array(8)].map((_,i) => { const a = new Date(monday); a.setDate(a.getDate()-7*(7-i)); const b = new Date(a); b.setDate(b.getDate()+7);
      return {label:nice(iso(a)), n:S.jobs.filter(j => j.applied_on && j.applied_on >= iso(a) && j.applied_on < iso(b)).length}; });
    const top = Math.max(1, ...weeks.map(w => w.n)), counts = STATUS.map(s => [s, S.jobs.filter(j => j.status === s).length]), most = Math.max(1, ...counts.map(c => c[1]));
    const own = role === "owner";
    return `<div class="row between"><h1>${own ? "Dashboard" : "Job search progress"}</h1>${own ? `<div class="row"><button data-act="share">Share with partner</button><button class="go" data-act="job">Add job</button></div>` : `<span class="soft">View only</span>`}</div>
    <div class="kpis"><div class="on"><div class="num">${weeks[7].n}</div>applied this week</div><div><div class="num">${sent.length}</div>applications sent</div><div><div class="num">${sent.length ? Math.round(heard.length/sent.length*100) + "%" : "–"}</div>heard back</div><div><div class="num">${S.jobs.filter(j => j.status === "Interviewing").length}</div>interviewing</div><div><div class="num">${quiet.length}</div>quiet for 2+ weeks</div></div>
    <div class="two"><section><h2>Applications per week</h2><div class="weeks">${weeks.map(w => `<div><b>${w.n}</b><i style="height:${w.n/top*120}px"></i><span>${esc(w.label)}</span></div>`).join("")}</div></section>
    <section><h2>Where things stand</h2><div>${counts.map(([s,n]) => `<div class="bar${s === "Interviewing" || s === "Offer" ? " hot" : ""}"><span>${s}</span><span><i style="width:${n/most*100}%"></i></span><b>${n}</b></div>`).join("")}</div></section></div>
    ${quiet.length ? `<section><h2>Worth a follow-up</h2><div>${quiet.map(j => `<p>${esc(j.company)}, ${esc(j.role)}: <b>${daysSince(j.applied_on)} days</b> since ${own ? "you applied" : "applying"}</p>`).join("")}</div></section>` : ""}
    ${own ? `<section><h2>People to reach out to</h2>${reachList()}</section>` : ""}
    <section><div class="row between"><h2>${own ? "Jobs and contacts" : "Jobs"}</h2>${own ? `<div class="row"><a href="#tracker">Open tracker</a><a href="#contacts">Open contacts</a></div>` : ""}</div>${trackerTable(S.jobs, true, true)}${loose ? `<p class="soft">${loose} ${loose === 1 ? "contact isn't" : "contacts aren't"} matched to a job yet. <a href="#contacts">Set the role you're applying to</a> to show them here.</p>` : ""}</section>`;
  },
  tracker() {
    return `<div class="row between"><h1>Job tracker</h1>${role === "owner" ? `<div class="row"><button data-act="import">Paste from Google Sheets</button><button class="go" data-act="job">Add job</button></div>` : `<span class="soft">View only</span>`}</div>
    <div class="grid"><label>Search<input id="q" type="search" value="${esc(filter.q)}" placeholder="Company, role or location"></label><label>Status<select id="fs"><option value="">All</option>${STATUS.map(s => `<option${filter.status === s ? " selected" : ""}>${s}</option>`).join("")}</select></label></div>${role === "owner" ? `<label class="check"><input type="checkbox" id="fk"${filter.known ? " checked" : ""}>Only jobs where I know someone</label>` : ""}<div id="rows">${filtered()}</div>`;
  },
  contacts() { return `<div class="row between"><h1>Contacts</h1><button class="go" data-act="contact">Add contact</button></div>${contactTable(S.contacts)}`; },
  networking() {
    const active = new Map(S.jobs.filter(j => !["Rejected","Withdrawn"].includes(j.status)).map(j => [norm(j.company), j.company]));
    const known = S.connections.filter(c => c.company && active.has(norm(c.company)));
    const tips = fresh("suggestions", "network");
    return `<div class="row between"><h1>Networking</h1><div class="row"><label class="btn row" style="display:flex" for="csv">Upload LinkedIn CSV</label><input id="csv" type="file" accept=".csv" style="position:absolute;width:1px;height:1px;min-height:0;padding:0;opacity:0"></div></div>
    <p class="soft">Get the file from LinkedIn: Settings, Data privacy, Get a copy of your data, Connections. ${S.connections.length.toLocaleString()} connections loaded.</p>
    <section><h2>Claude suggests</h2>${tips.length ? tips.map(t => `<div class="item"><div><b>${esc(t.person)}</b>, ${esc(t.person_role)} at ${esc(t.company)} ${linkTo(t.linkedin, "Profile")}</div><p>${esc(t.reason)}</p>${t.draft ? `<div class="draft">${esc(t.draft)}</div>` : ""}<div class="row">${t.draft ? `<button data-act="copy" data-id="${esc(t.id)}">Copy message</button>` : ""}<button data-act="tipContact" data-id="${esc(t.id)}">Add to contacts</button><button class="link" data-act="tipNo" data-id="${esc(t.id)}">Dismiss</button></div></div>`).join("") : `<p class="empty">No suggestions right now.</p>`}</section>
    <section><h2>People you know where you're applying</h2>${known.length ? `<div class="scroll"><table><thead><tr><th>Name</th><th>Position</th><th>Company</th><th>Connected</th><th>Profile</th></tr></thead><tbody>${known.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.position)}</td><td>${esc(c.company)}</td><td>${esc(c.connected_on)}</td><td>${linkTo(c.url, "Open")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">No matches yet. Upload your connections, or add more jobs.</p>`}</section>`;
  },
  finder() {
    const list = fresh("finds").sort((a,b) => (b.score||0) - (a.score||0));
    return `<h1>Job finder</h1><p class="soft">New matches from the Job Scout, best fit first.</p><div>${list.length ? list.map(f => `<div class="item"><div class="row" style="flex-wrap:nowrap;align-items:start"><span class="score">${esc(f.score ?? "–")}</span><div><b>${esc(f.role)}</b><br>${esc([f.company, f.location, f.salary].filter(Boolean).join(" · "))}<br><span class="soft">${esc(f.reason)} Found ${esc(nice(f.found_on))}${f.source ? " on " + esc(f.source) : ""}.</span></div></div><div class="row"><button class="go" data-act="findYes" data-id="${esc(f.id)}">Add to tracker</button>${linkTo(f.url, "View posting")}${peopleFor(f).length ? `<button data-act="people" data-id="${esc(f.id)}">Contact ${esc(peopleFor(f)[0].name)}${peopleFor(f).length > 1 ? ` +${peopleFor(f).length-1}` : ""}</button>` : ""}<button class="link" data-act="findNo" data-id="${esc(f.id)}">Dismiss</button></div></div>`).join("") : `<p class="empty">Nothing new. The Job Scout adds matches here after each run.</p>`}</div>`;
  },
  agents() {
    const p = S.preferences[0] || {}, up = fresh("suggestions", "status");
    const field = (k, l, h) => `<label>${l}<input name="${k}" value="${esc(p[k])}" placeholder="${h}"></label>`;
    return `<h1>Agents</h1><section><h2>Waiting for your OK</h2>${up.length ? up.map(s => { const j = S.jobs.find(x => x.id === s.job_id) || {}; return `<div class="item"><p>${esc(j.company)}, ${esc(j.role)}: change <b>${esc(j.status)}</b> to <b>${esc(s.new_status)}</b>?</p><p class="soft">${esc(s.reason)}</p><div class="row"><button class="go" data-act="upYes" data-id="${esc(s.id)}">Approve</button><button data-act="tipNo" data-id="${esc(s.id)}">Dismiss</button></div></div>`; }).join("") : `<p class="empty">Nothing to approve.</p>`}</section>
    <section><h2>What to look for</h2><form id="prefs"><div class="grid">${field("roles","Roles","Product manager, analyst")}${field("locations","Locations","New York, Remote")}${field("level","Experience level","Early career")}${field("min_salary","Lowest salary you'd accept","80000")}${field("companies","Target companies","Separate with commas")}${field("avoid","Skip anything mentioning","Commission only")}</div>
    <div class="row">${[["pause_scout","Pause Job Scout"],["pause_inbox","Pause Inbox Tracker"],["pause_network","Pause Network Scout"]].map(([k,l]) => `<label class="check"><input type="checkbox" name="${k}"${p[k] ? " checked" : ""}>${l}</label>`).join("")}</div><div><button class="go">Save preferences</button></div></form></section>
    <section><h2>Recent activity</h2>${S.agent_log.length ? [...S.agent_log].sort((a,b) => b.at.localeCompare(a.at)).slice(0,20).map(l => `<div class="item"><p><b>${esc(l.agent)}</b> ${esc(new Date(l.at).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}<br>${esc(l.summary)}</p></div>`).join("") : `<p class="empty">No runs yet.</p>`}</section>`;
  }
};
function filtered() {
  const q = filter.q.toLowerCase();
  return trackerTable(S.jobs.filter(j => (!filter.status || j.status === filter.status) && (role !== "owner" || !filter.known || peopleFor(j).length) && [j.company,j.role,j.location].join(" ").toLowerCase().includes(q)), true);
}
function render() {
  if (!role) return;
  indexPeople();
  const allowed = role === "owner" ? Object.keys(PAGES) : shared ? ["dashboard"] : ["dashboard","tracker"];
  let page = location.hash.slice(1); if (!allowed.includes(page)) page = allowed[0];
  const badge = {finder: role === "owner" ? fresh("finds").length : 0, agents: role === "owner" ? fresh("suggestions","status").length : 0};
  $("#nav").innerHTML = allowed.map(p => `<a href="#${p}"${p === page ? ' aria-current="page"' : ""}>${PAGES[p]}${badge[p] ? ` (${badge[p]})` : ""}</a>`).join("");
  $("#top").hidden = shared; $("#pw").hidden = $("#out").hidden = demo;
  $("#view").innerHTML = views[page]();
}

/* ---------- Dialogs ---------- */
const val = f => Object.fromEntries([...new FormData(f)].map(([k,v]) => [k, typeof v === "string" ? v.trim() : v]));
function dialog(html, onSave) {
  const d = $("#dlg"); d.innerHTML = html; if (!d.open) d.showModal();
  d.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const b = e.target.querySelector(".go"); b.disabled = true;
    try { await onSave(val(e.target)); d.close(); render(); } catch (x) { fail(x); } finally { b.disabled = false; }
  };
}
const inp = (n, l, v, extra = "") => `<label>${l}<input name="${n}" value="${esc(v)}" ${extra}></label>`;
const foot = del => `<div class="row between"><div class="row"><button class="go">Save</button><button type="button" data-act="close">Cancel</button></div>${del ? `<button type="button" class="link" data-act="${del}">Delete</button>` : ""}</div>`;
function fromLink(u) {
  try { const x = new URL(u), seg = x.pathname.split("/").filter(Boolean);
    const slug = /greenhouse\.io|lever\.co|ashbyhq\.com/.test(x.hostname) ? seg[0] : x.hostname.replace(/^(www|jobs|careers|apply)\./, "").split(".")[0];
    return decodeURIComponent(slug || "").replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  } catch { return ""; }
}
function jobDialog(id) {
  const j = S.jobs.find(x => x.id === id) || {status:"Saved"}, p = priv(id);
  dialog(`<form data-id="${esc(id || "")}"><h2>${id ? "Edit job" : "Add job"}</h2>${id ? "" : `<p class="soft">Only have a link? Paste it and save. Claude fills in the rest on its next run.</p>`}
    ${inp("url","Link to the posting",j.url,'type="url" placeholder="https://"')}
    <div class="grid">${inp("company","Company",j.company)}${inp("role","Role",j.role)}${inp("location","Location",j.location)}<label>Status<select name="status">${STATUS.map(s => `<option${s === j.status ? " selected" : ""}>${s}</option>`).join("")}</select></label>${inp("applied_on","Date applied",j.applied_on,'type="date"')}</div>
    <p class="soft small">Your partner never sees anything below this line.</p>
    <div class="grid">${inp("salary","Salary expectation",p.salary)}${inp("contact_name","Contact name",p.contact_name)}${inp("contact_email","Contact email",p.contact_email,'type="email"')}</div>
    <label>Notes<textarea name="notes" rows="2">${esc(p.notes)}</textarea></label><label>Job description<textarea name="description" rows="4" placeholder="Paste the posting text">${esc(p.description)}</textarea></label>${foot(id && "delJob")}</form>`,
  async v => {
    if (v.url && !safeUrl(v.url)) throw new Error("The link needs to start with https://");
    if (!v.company && !v.url && !v.description) throw new Error("Add a company, a link or the posting text.");
    const pending = !v.company || !v.role;
    const row = {company: v.company || fromLink(v.url) || "Unknown company", role: v.role || "Role to be filled in", location: v.location || null, status: v.status,
      applied_on: v.applied_on || (v.status !== "Saved" && !id ? iso(new Date()) : null), url: v.url || null, needs_details: pending || (!!j.needs_details && v.role === j.role)};
    let jid = id; if (id) await db.update("jobs", id, row); else jid = (await db.insert("jobs", {...row, source:"Manual"}))[0].id;
    await db.savePrivate({job_id:jid, salary:v.salary, contact_name:v.contact_name, contact_email:v.contact_email, notes:v.notes, description:v.description});
  });
}
const shareUrl = () => `${location.href.split("#")[0]}#share=${S.share[0].token}`;
function shareDialog() {
  const on = S.share.length > 0, d = $("#dlg");
  d.innerHTML = `<div style="display:grid;gap:14px"><h2>Share with your partner</h2><p>Your partner opens the link and sees your progress and job list. No login needed, and they can't change anything. Salary, contacts, notes and your other pages stay hidden.</p>${on ? `<label>Private link<input id="shareLink" readonly value="${esc(shareUrl())}"></label><p class="soft">Anyone who has this link can open it, so send it only to your partner. If it gets out, make a new one and the old link stops working.</p>
    <div class="row"><button class="go" data-act="copyShare">Copy link</button><button data-act="newShare">Make a new link</button><button class="link" data-act="offShare">Turn off</button></div>` : `<div class="row"><button class="go" data-act="newShare">Create link</button></div>`}${demo ? `<p class="soft">This is the sample version. Create the real link on your live site.</p>` : ""}<div class="row"><button data-act="close">Close</button></div></div>`;
  if (!d.open) d.showModal();
}
const SHARE_ACTS = {
  async copyShare(b) { try { await navigator.clipboard.writeText(shareUrl()); b.textContent = "Copied"; } catch { $("#shareLink").select(); toast("Copying was blocked. The link is selected, so copy it from there."); } },
  async newShare(b) {
    if (S.share.length && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Click again. The old link will stop working"; return; }
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, "0")).join("");
    if (S.share.length) await db.update("share", 1, {token}); else await db.insert("share", {id:1, token});
    shareDialog();
  },
  async offShare() { await db.remove("share", 1); shareDialog(); toast("The link is off."); }
};
function contactDialog(id, preset) {
  const c = S.contacts.find(x => x.id === id) || preset || {};
  dialog(`<form data-id="${esc(id || "")}"><h2>${id ? "Edit contact" : "Add contact"}</h2><div class="grid">${inp("company","Company",c.company,'required list="dlCo"')}${inp("applying_role","Role I'm applying to",c.applying_role,'list="dlRole"')}${inp("name","Contact name",c.name,"required")}${inp("role","Their role",c.role)}${inp("email","Email",c.email,'type="email"')}${inp("phone","Phone",c.phone,'type="tel"')}${inp("linkedin","LinkedIn profile",c.linkedin,'type="url" placeholder="https://"')}</div><label>Notes<textarea name="notes" rows="2">${esc(c.notes)}</textarea></label><p class="soft small">Company and the role you're applying to link this person to that job on your dashboard.</p><datalist id="dlCo">${[...new Set(S.jobs.map(j => j.company))].map(x => `<option value="${esc(x)}"></option>`).join("")}</datalist><datalist id="dlRole">${[...new Set(S.jobs.map(j => j.role))].map(x => `<option value="${esc(x)}"></option>`).join("")}</datalist>${foot(id && "delContact")}</form>`,
    v => id ? db.update("contacts", id, v) : db.insert("contacts", v));
}
function parseRows(text, sep) {
  const rows = [[]]; let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (quoted) { if (c === '"') { if (text[i+1] === '"') { cell += c; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c; }
  rows.at(-1).push(cell);
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
function toDate(s) { if (!s) return null; if (/^\d{4}-\d\d-\d\d$/.test(s)) return s; const d = new Date(s); return isNaN(d) ? null : iso(d); }
function importDialog() {
  dialog(`<form><h2>Paste from Google Sheets</h2><p>Select your rows in the Sheet, including the header row, then copy and paste here. Company is required. Role, Status, Location, Date applied, Link, Salary, Contact, Email, Notes and Description are used if present.</p><label>Rows<textarea name="rows" rows="9" required></textarea></label>${foot()}</form>`,
  async v => {
    const [head, ...rows] = parseRows(v.rows, "\t");
    const col = re => head.findIndex(h => re.test(h)), at = {company:col(/company|employer/i), role:col(/^role|title|position/i), status:col(/status|stage/i), location:col(/location|city/i), date:col(/date|applied/i), url:col(/link|url/i), salary:col(/salary|pay|comp(ensation)?$/i), contact:col(/contact/i), email:col(/e-?mail/i), notes:col(/note/i), desc:col(/desc/i)};
    if (at.company < 0) throw new Error("I couldn't find a Company column. Include the header row.");
    let added = 0, skipped = 0;
    for (const r of rows) { const g = k => at[k] < 0 ? "" : r[at[k]] || "";
      if (!g("company")) { skipped++; continue; }
      const date = toDate(g("date"));
      const job = {company:g("company"), role:g("role") || "Role to be filled in", location:g("location") || null, status:STATUS.find(s => s.toLowerCase() === g("status").toLowerCase()) || (date ? "Applied" : "Saved"), applied_on:date, url:safeUrl(g("url")) || null, source:"Google Sheets", needs_details:!g("role")};
      if (S.jobs.some(x => same(x, job) && (!job.needs_details || (x.url || "") === (job.url || "")))) { skipped++; continue; }
      const [made] = await db.insert("jobs", job); added++;
      await db.savePrivate({job_id:made.id, salary:g("salary"), contact_name:g("contact"), contact_email:g("email"), notes:g("notes"), description:g("desc")}); }
    toast(`Added ${added}. Skipped ${skipped} that were duplicates or had no company.`);
  });
}
async function importConnections(file) {
  const rows = parseRows(await file.text(), ","), h = rows.findIndex(r => r.includes("First Name"));
  if (h < 0) throw new Error("That doesn't look like LinkedIn's Connections.csv.");
  const i = n => rows[h].indexOf(n), get = (r, n) => i(n) < 0 ? "" : r[i(n)] || "";
  const list = rows.slice(h+1).map(r => ({name:`${get(r,"First Name")} ${get(r,"Last Name")}`.trim(), company:get(r,"Company"), position:get(r,"Position"), url:get(r,"URL"), connected_on:get(r,"Connected On")})).filter(x => x.name);
  if (!list.length) throw new Error("No connections found in that file.");
  await db.clear("connections"); await db.insert("connections", list); toast(`Loaded ${list.length.toLocaleString()} connections.`);
}

/* ---------- Actions ---------- */
const acts = {
  job: id => jobDialog(id), contact: id => contactDialog(id), import: importDialog, people: id => peopleDialog(id), share: shareDialog, contactFor: id => { const j = jobOrFind(id); contactDialog("", {company:j.company, applying_role:j.role}); }, close: () => $("#dlg").close(),
  async findYes(id) { const f = S.finds.find(x => x.id === id); const [j] = await db.insert("jobs", {company:f.company, role:f.role, location:f.location || null, url:f.url, status:"Saved", applied_on:null, source:"Job finder", needs_details:false});
    await db.savePrivate({job_id:j.id, salary:f.salary || ""}); await db.update("finds", id, {state:"added"}); toast("Added to your tracker as Saved."); },
  findNo: id => db.update("finds", id, {state:"dismissed"}), tipNo: id => db.update("suggestions", id, {state:"dismissed"}),
  async upYes(id) { const s = S.suggestions.find(x => x.id === id); await setStatus(s.job_id, s.new_status); await db.update("suggestions", id, {state:"done"}); },
  async copy(id) { try { await navigator.clipboard.writeText(S.suggestions.find(x => x.id === id).draft); toast("Copied."); } catch { toast("Copying was blocked. Select the text instead."); } return false; },
  async tipContact(id) { const t = S.suggestions.find(x => x.id === id); await db.insert("contacts", {company:t.company, name:t.person, role:t.person_role, applying_role:roleFor(t), linkedin:t.linkedin || ""}); await db.update("suggestions", id, {state:"done"}); toast("Added to contacts."); }
};
// Which job a networking suggestion is for: the one it names, or the only open job there.
function roleFor(t) { const at = S.jobs.filter(j => OPEN.includes(j.status) && norm(j.company) === norm(t.company)); return S.jobs.find(j => j.id === t.job_id)?.role || (at.length === 1 ? at[0].role : ""); }
const DIALOG_ACTS = ["job","contact","import","people","contactFor","share","close"];
const setStatus = (id, status) => { const j = S.jobs.find(x => x.id === id), patch = {status}; if (status !== "Saved" && !j.applied_on) patch.applied_on = iso(new Date()); return db.update("jobs", id, patch); };
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act, id = b.dataset.id;
  if (DIALOG_ACTS.includes(a)) return acts[a](id);
  if (a === "delJob" || a === "delContact") {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = "Click again to delete for good"; return; }
    try { await db.remove(a === "delJob" ? "jobs" : "contacts", b.closest("form").dataset.id); $("#dlg").close(); render(); } catch (x) { fail(x); } return;
  }
  if (SHARE_ACTS[a]) { b.disabled = true; try { await SHARE_ACTS[a](b); } catch (x) { fail(x); } finally { b.disabled = false; } return; }
  if (a === "copyDraft") {
    try { await navigator.clipboard.writeText(b.closest(".item").querySelector(".draft").textContent); b.textContent = "Copied"; } catch { b.textContent = "Copying was blocked. Select the text instead."; } return;
  }
  if (a === "linkContact") {
    const j = jobOrFind(id), x = peopleFor(j).find(p => p.name === b.dataset.name); b.disabled = true;
    try { await db.insert("contacts", {company:j.company, applying_role:j.role, name:x.name, role:x.title || "", email:x.email || "", phone:x.phone || "", linkedin:x.link || ""}); render(); peopleDialog(id); } catch (e) { fail(e); b.disabled = false; } return;
  }
  b.disabled = true;
  try { if (await acts[a](id) !== false) render(); } catch (x) { fail(x); } finally { b.disabled = false; }
});
document.addEventListener("change", async e => {
  const t = e.target;
  try {
    if (t.dataset.status) { await setStatus(t.dataset.status, t.value); render(); }
    else if (t.id === "fs") { filter.status = t.value; $("#rows").innerHTML = filtered(); }
    else if (t.id === "fk") { filter.known = t.checked; $("#rows").innerHTML = filtered(); }
    else if (t.id === "csv" && t.files[0]) { await importConnections(t.files[0]); render(); }
  } catch (x) { fail(x); render(); }
});
document.addEventListener("input", e => { if (e.target.id === "q") { filter.q = e.target.value; $("#rows").innerHTML = filtered(); } });
document.addEventListener("submit", async e => {
  if (e.target.id !== "prefs") return; e.preventDefault();
  const v = val(e.target); for (const k of ["pause_scout","pause_inbox","pause_network"]) v[k] = k in v;
  try { await db.update("preferences", 1, v); toast("Preferences saved."); } catch (x) { fail(x); }
});
$("#dlg").addEventListener("close", e => { if (!e.target.open) e.target.innerHTML = ""; });
addEventListener("hashchange", () => { if (shared || location.hash.startsWith("#share=")) return location.reload(); render(); scrollTo(0, 0); });

/* ---------- Login ---------- */
function message(title, text) { $("#top").hidden = true; $("#view").innerHTML = `<div id="login"><h1>${esc(title)}</h1><p>${esc(text)}</p></div>`; }
function loginView() {
  role = null; S = {}; $("#top").hidden = true;
  $("#view").innerHTML = `<form id="login"><h1>Job search hub</h1><p class="soft">Private. Log in with the account you were given.</p>${inp("email","Email","",'type="email" autocomplete="username" required')}${inp("password","Password","",'type="password" autocomplete="current-password" required')}<div><button class="go">Log in</button></div><p id="err" role="alert"></p></form>`;
  $("#login").onsubmit = async e => { e.preventDefault(); const v = val(e.target); const {error} = await sb.auth.signInWithPassword({email:v.email, password:new FormData(e.target).get("password")});
    if (error) $("#err").textContent = "That didn't work. Check the email and password."; else enter(); };
}
async function enter() {
  try {
    role = await run(sb.rpc("my_role"));
    if (!role) { message("No access yet", "You're logged in, but this account hasn't been given a role. Run roles.sql."); $("#top").hidden = false; $("#nav").innerHTML = ""; return; }
    const tables = role === "owner" ? ["jobs", ...OWNER_TABLES] : ["jobs"];
    const got = await Promise.all(tables.map(t => db.list(t))); S = {}; tables.forEach((t, i) => S[t] = got[i]); render();
  } catch (x) { console.error(x); message("Can't load your data", "Check that the Supabase project is running and that schema.sql was run. " + (x.message || "")); }
}
async function openShared(token) {
  shared = true;
  try {
    const jobs = await run(sb.rpc("shared_jobs", {p_token:token}));
    if (!jobs) return message("This link isn't active", "It may have been turned off or replaced. Ask for a new one.");
    role = "partner"; S = {jobs}; render();
  } catch (x) { console.error(x); message("Can't load this page", "Check your connection and reload."); }
}
$("#out").onclick = async () => { await sb.auth.signOut(); loginView(); };
$("#pw").onclick = () => dialog(`<form><h2>Change password</h2>${inp("password","New password","",'type="password" minlength="12" autocomplete="new-password" required')}${foot()}</form>`,
  async v => { const {error} = await sb.auth.updateUser({password:$("#dlg [name=password]").value}); if (error) throw error; toast("Password changed."); });

function demoAs(r) {
  role = r; if (!S.jobs) S = sample();
  $("#demo").hidden = false; $("#demoText").textContent = r === "owner" ? "Sample data. Changes disappear when you reload." : "Sample data. This is what your partner sees.";
  $("#demoSwitch").textContent = r === "owner" ? "View as partner" : "View as you"; $("#demoSwitch").onclick = () => demoAs(r === "owner" ? "partner" : "owner"); render();
}
if (demo) demoAs("owner");
else if (/^sb_secret_/.test(cfg.supabasePublishableKey) || (() => { try { return JSON.parse(atob(cfg.supabasePublishableKey.split(".")[1])).role === "service_role"; } catch { return false; } })())
  message("Wrong key", "config.js has a secret key. Replace it with the publishable key, then delete the secret key in Supabase, because it has been made public.");
else if (!window.supabase) message("Can't load", "A required script was blocked. Check your connection or ad blocker, then reload.");
else { sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey); const key = location.hash.match(/^#share=([0-9a-f]+)$/); if (key) openShared(key[1]); else sb.auth.getSession().then(({data}) => data.session ? enter() : loginView()); }
}
