importScripts('defaults.js', 'claude.js');
const store = chrome.storage.local;
const CAP = { apply: 'capApply', connect: 'capConnect', message: 'capMessage' };

async function quota(kind) {
  const { counts = {} } = await store.get('counts');
  const used = counts.day === today() ? counts[kind] || 0 : 0;
  return { left: (await getAll()).settings[CAP[kind]] - used };
}
async function count(kind) {
  let { counts = {} } = await store.get('counts');
  if (counts.day !== today()) counts = { day: today() };
  counts[kind] = (counts[kind] || 0) + 1;
  await store.set({ counts });
}
async function track(job) {
  const { tracker = [] } = await store.get('tracker');
  const found = tracker.find(t => t.url === job.url);
  if (found) found.status = job.status;
  else tracker.unshift({ ...job, date: today() });
  await store.set({ tracker });
}
async function log(line) {
  const { status = '' } = await store.get('status');
  await store.set({ status: (status ? status + '\n' : '') + line });
}

async function end(why) {
  await store.remove('run');
  await chrome.alarms.clear('stall');
  if (why) await log(why);
}
async function next() {
  const { run } = await store.get('run');
  if (!run) return;
  if (!run.queue.length) return end('Run finished.');
  if ((await quota(run.kind)).left <= 0) return end('Daily limit reached.');
  run.current = { ...run.queue.shift(), id: Date.now(), kind: run.kind, template: run.template };
  run.claimed = false;
  await store.set({ run });
  chrome.alarms.create('stall', { delayInMinutes: 1.5 });
  try {
    await chrome.tabs.update(run.tabId, { url: run.current.url });
  } catch {
    await end('Stopped: the outreach tab was closed.');
  }
}

async function startOutreach({ kind, lines }) {
  if ((await store.get('run')).run) return { error: 'A run is already in progress.' };
  const done = new Set((await store.get('contacted')).contacted || []);
  const queue = lines.split('\n').map(l => {
    const [url, company = ''] = l.split('|').map(s => s.trim());
    return /^https:\/\/www\.linkedin\.com\/in\/[^/?\s]+/.test(url) ? { url, company } : null;
  }).filter(q => q && !done.has(kind + ' ' + q.url));
  if (!queue.length) return { error: 'No new profile links found.' };
  const template = (await getAll()).templates[kind];
  const tab = await chrome.tabs.create({ url: 'about:blank' });
  await store.set({ run: { kind, queue, template, tabId: tab.id }, status: `Starting ${kind} for ${queue.length} profiles.` });
  await next();
  return { ok: true };
}

async function taskDone(msg) {
  const { run, contacted = [] } = await store.get(['run', 'contacted']);
  if (!run || run.current.id !== msg.id) return;
  await log(`${msg.result}: ${run.current.url}${msg.why ? ' (' + msg.why + ')' : ''}`);
  if (msg.result === 'blocked') return end('Stopped: LinkedIn showed a check or limit warning.');
  if (msg.result === 'dry') return end('Dry run: review the draft in the tab. Nothing was sent.');
  if (msg.result === 'sent' || msg.result === 'unconfirmed') {
    await count(run.kind);
    await store.set({ contacted: [...contacted, run.kind + ' ' + run.current.url] });
  }
  setTimeout(next, 3000);
}

chrome.alarms.onAlarm.addListener(() => end('Stopped: the page took too long. Check the tab before restarting.'));

// One message at a time, so counters and the tracker are not overwritten.
let chain = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type.startsWith('jc:')) return; // handled in claude.js
  chain = chain.then(async () => {
    switch (msg.type) {
      case 'quota': return quota(msg.kind);
      case 'count': return count(msg.kind);
      case 'track': return track(msg.job);
      case 'outreach': return startOutreach(msg);
      case 'stopOutreach': return end('Stopped by you.');
      case 'whatTask': {
        const { run } = await store.get('run');
        if (!run || run.tabId !== sender.tab?.id || run.claimed) return null;
        run.claimed = true;
        await store.set({ run });
        return run.current;
      }
      case 'taskDone': return taskDone(msg);
    }
  }).then(reply, e => reply({ error: e.message }));
  return true;
});
