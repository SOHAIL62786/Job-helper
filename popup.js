const $ = id => document.getElementById(id);
const show = t => { $('status').textContent = t; };
const tab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

(async () => {
  const d = await getAll();
  $('dry').checked = d.settings.dryRun;
  $('filter').checked = d.filters.enabled;
  show((await chrome.storage.local.get('status')).status || '');
  $('dry').onchange = async () => chrome.storage.local.set({ settings: { ...(await getAll()).settings, dryRun: $('dry').checked } });
  $('filter').onchange = async () => chrome.storage.local.set({ filters: { ...(await getAll()).filters, enabled: $('filter').checked } });
})();
chrome.storage.onChanged.addListener(c => c.status && show(c.status.newValue));

$('apply').onclick = async () => {
  try {
    await chrome.tabs.sendMessage((await tab()).id, { type: 'autoApply' });
    show('Running. Keep the LinkedIn tab open and visible.');
  } catch { show('Open a LinkedIn job search page, reload it, then try again.'); }
};
$('fill').onclick = async () => {
  try {
    const target = { tabId: (await tab()).id, allFrames: true };
    await chrome.scripting.executeScript({ target, files: ['defaults.js', 'lib.js'] });
    const res = await chrome.scripting.executeScript({ target, func: async () => JA.fill(document, await getAll()) });
    const filled = res.reduce((n, r) => n + (r.result?.filled || 0), 0);
    const missing = res.flatMap(r => r.result?.missing || []);
    show(`Filled ${filled} fields.` + (missing.length ? '\nStill needed:\n- ' + missing.join('\n- ') : '') + '\nCheck the form, then submit it yourself.');
  } catch (e) { show('Could not fill this page: ' + e.message); }
};
$('save').onclick = async () => {
  const t = await tab();
  await chrome.runtime.sendMessage({ type: 'track', job: { title: t.title, company: '', url: t.url, status: 'Saved' } });
  show('Saved.');
};
$('collect').onclick = async () => {
  try {
    await chrome.tabs.sendMessage((await tab()).id, { type: 'jc:collect', pages: Math.max(1, Math.min(10, +$('pages').value || 1)) });
    show('Running. Keep the LinkedIn tab open and visible.');
  } catch { show('Open a LinkedIn job search page, reload it, then try again.'); }
};
$('copy').onclick = () => chrome.runtime.sendMessage({ type: 'jc:copy', autoSend: $('autoSend').checked });
$('clear').onclick = () => chrome.runtime.sendMessage({ type: 'jc:clear' });

$('stop').onclick = async () => {
  await chrome.runtime.sendMessage({ type: 'jc:stop' });
  await chrome.runtime.sendMessage({ type: 'stopOutreach' });
  try { await chrome.tabs.sendMessage((await tab()).id, { type: 'stop' }); } catch {}
};
$('options').onclick = () => chrome.runtime.openOptionsPage();
