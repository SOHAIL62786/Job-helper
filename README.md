# Sohail Job Assistant (Chrome extension)

## Install
1. Unzip. Open `chrome://extensions`, turn on **Developer mode**.
2. **Load unpacked** and pick the `job-assistant` folder.
3. Open the extension's settings. Fill in profile, resume and saved answers, then **Save**.

## Use
- **Dry run is on by default.** It fills forms and drafts, then stops before Submit/Send. Turn it off in the popup for fully automatic runs.
- **Auto-apply:** open a LinkedIn job search (Easy Apply filter on), reload once, click *Auto-apply*. It works through the jobs on the current page.
- **Company career sites:** *Fill the form on this page* fills only. You submit.
- **Outreach:** paste profile links in settings. Messages work only for people you can already message.
- A job with a required question you haven't answered is skipped and listed in the popup. Add the answer and run again.

## Collect jobs into Claude
1. Open a LinkedIn job search, reload it once, click **1. Open company-site jobs**. Easy Apply jobs are left alone.
2. Keep a logged-in claude.ai tab open and click **2. Copy those tabs into Claude**. By default the text is pasted and you press Send. Start from a new chat.

The extension needs access to all sites to read the company career pages. Page text is untrusted, so check it before sending, especially if your Claude chat has connectors such as Gmail or Drive.

## Risk
LinkedIn's User Agreement forbids automated activity. Your account can be restricted or banned, even with daily limits. The extension does not try to hide from detection, and stops when it sees a security check or limit warning.

## Maintenance
LinkedIn changes its page layout often. Selectors are in `linkedin.js`.
