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

## Risk
LinkedIn's User Agreement forbids automated activity. Your account can be restricted or banned, even with daily limits. The extension does not try to hide from detection, and stops when it sees a security check or limit warning.

## Maintenance
LinkedIn changes its page layout often. Selectors are in `linkedin.js`.
