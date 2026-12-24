const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const STATUSES = ['Saved', 'Applied', 'Check manually', 'Interview', 'Offer', 'Rejected'];
const LABELS = { include: 'Title/card must contain one of', exclude: 'Hide if it contains', companies: 'Hide these companies', locations: 'Only these locations', maxYears: 'Skip if job asks more than this many years', capApply: 'Applications per day', capConnect: 'Connection requests per day', capMessage: 'Messages per day', connect: 'Connection note', message: 'Message' };
const human = k => LABELS[k] || k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

function inputs(group, values, keys) {
  for (const k of keys) {
    const label = document.createElement('label');
    label.textContent = human(k);
    const el = document.createElement(group === 'templates' ? 'textarea' : 'input');
    if (el.tagName === 'INPUT') el.type = group === 'settings' ? 'number' : 'text';
    else el.rows = 4;
    el.id = group + '.' + k;
    el.value = values[k];
    label.append(el);
    $(group).append(label);
  }
}

async function rows() {
  const { tracker = [] } = await store.get('tracker');
  $('rows').replaceChildren(...tracker.map(job => {
    const tr = document.createElement('tr');
    const cell = content => { const td = document.createElement('td'); td.append(content); tr.append(td); };
    const a = Object.assign(document.createElement('a'), { textContent: job.title, target: '_blank' });
    if (/^https?:/.test(job.url)) a.href = job.url;
    const sel = document.createElement('select');
    sel.append(...STATUSES.map(s => new Option(s, s, false, s === job.status)));
    sel.onchange = () => chrome.runtime.sendMessage({ type: 'track', job: { ...job, status: sel.value } });
    const del = Object.assign(document.createElement('button'), { textContent: 'Remove' });
    del.onclick = async () => store.set({ tracker: (await store.get('tracker')).tracker.filter(t => t.url !== job.url) });
    cell(job.date); cell(a); cell(job.company); cell(sel); cell(del);
    return tr;
  }));
}

(async () => {
  const d = await getAll();
  inputs('profile', d.profile, Object.keys(DEFAULTS.profile));
  inputs('filters', d.filters, ['include', 'exclude', 'companies', 'locations', 'maxYears']);
  inputs('templates', d.templates, ['connect', 'message']);
  inputs('settings', d.settings, ['capApply', 'capConnect', 'capMessage']);
  $('answers').value = d.answers;
  $('resumeName').textContent = d.resume ? 'Saved: ' + d.resume.name : '';
  $('status').textContent = (await store.get('status')).status || '';
  rows();
})();

async function save() {
  const d = await getAll();
  const out = { answers: $('answers').value };
  for (const g of ['profile', 'filters', 'templates', 'settings']) {
    out[g] = { ...d[g] };
    for (const el of $(g).querySelectorAll('input, textarea'))
      out[g][el.id.split('.')[1]] = g === 'settings' ? Math.max(0, parseInt(el.value, 10) || 0) : el.value.trim();
  }
  await store.set(out);
  $('saved').textContent = 'Saved';
  setTimeout(() => { $('saved').textContent = ''; }, 1500);
}
$('saveBtn').onclick = save;

$('resume').onchange = () => {
  const f = $('resume').files[0];
  if (!f || f.size > 4e6) { $('resumeName').textContent = 'File must be under 4 MB.'; return; }
  const r = new FileReader();
  r.onload = async () => { await store.set({ resume: { name: f.name, type: f.type, data: r.result } }); $('resumeName').textContent = 'Saved: ' + f.name; };
  r.readAsDataURL(f);
};

for (const kind of ['connect', 'message']) $(kind).onclick = async () => {
  await save();
  const r = await chrome.runtime.sendMessage({ type: 'outreach', kind, lines: $('queue').value });
  if (r?.error) $('status').textContent = r.error;
};
$('stop').onclick = () => chrome.runtime.sendMessage({ type: 'stopOutreach' });

$('csv').onclick = async () => {
  const { tracker = [] } = await store.get('tracker');
  // Leading =+-@ would run as a formula in Excel.
  const q = v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const csv = [['Date', 'Title', 'Company', 'Status', 'URL'], ...tracker.map(t => [t.date, t.title, t.company, t.status, t.url])].map(r => r.map(q).join(',')).join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: 'job-tracker.csv' });
  a.click();
};
chrome.storage.onChanged.addListener(c => {
  if (c.status) $('status').textContent = c.status.newValue;
  if (c.tracker) rows();
});
