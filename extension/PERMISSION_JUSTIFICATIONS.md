# Chrome Web Store listing copy

Paste each block into the matching Chrome Web Store field (max 1000 characters).

## Single purpose

Interviewly helps signed-in users prepare and submit job applications from Chrome. From the side panel, a user can save a job listing, fill an employer application form with their Interviewly profile and resume, download a tailored resume PDF, and optionally draft application-question answers in their ChatGPT session. Every feature is part of that one job-application workflow. The extension does not provide unrelated tools such as ad blocking, shopping, or general browsing.

# Permission justifications

## storage

Stores Interviewly settings and in-progress job-apply state on the device only: keyword highlight lists, the selected side-panel tab, batch-apply progress, bot-apply logs, ChatGPT frame/prompt preferences, and pending hotkey actions. This lets Auto-fill, batch apply, and bot apply continue after a restart without sending that local state to third parties.

## cookies

Reads and clears NextAuth session cookies on the Interviewly site origin only so the side panel can sign in, call the Interviewly API, and sign out. The extension does not read cookies from other websites.

## downloads

Saves generated resume PDFs to the user’s Downloads folder during batch apply, and removes a previous Interviewly PDF of the same name so files can be overwritten cleanly. Used only for Interviewly resume files the user requested.

## tabs

Opens, reads, updates, and closes tabs the user starts for job applications: the active job page for Auto-fill, employer apply tabs for bot apply, and the ChatGPT helper page. Needed to get the tab URL/id and send messages to that page. Not used to record general browsing.

## scripting

Injects Interviewly content scripts into the job or ChatGPT tab the user is working on, so the extension can read the listing, fill the application form, or talk to ChatGPT. Scripts run only for those user-started actions, not on every page load.

## activeTab

Lets the extension act on the tab the user is looking at when they open the side panel, use a keyboard shortcut, or choose Auto-fill / store-to-app / highlight keywords. Access is limited to that user-initiated tab.

## sidePanel

Shows the Interviewly side panel, which is the main UI for sign-in, Auto-fill, batch apply, bot apply, and ChatGPT. The toolbar icon and keyboard shortcuts open this panel.

## contextMenus

Adds a right-click “Open Interviewly” item so the user can open the side panel from a job page without using the toolbar.

## debugger

Attaches Chrome DevTools Protocol only to Interviewly-controlled ChatGPT and application tabs. Used to keep ChatGPT usable in the background, type answers into the ChatGPT composer, and dispatch real clicks on apply forms that ignore normal scripted clicks. Detached when the run finishes. Not used to inspect unrelated sites.

## clipboardWrite

Copies Interviewly profile fields (name, email, phone, and similar) to the clipboard when the user clicks copy in batch apply, so they can paste into an employer form. Does not read the clipboard.

## webNavigation

Reads frame IDs in the ChatGPT helper tab so scripts run in the correct chatgpt.com iframe (ChatGPT nests frames). Used only to target that helper page, not to log navigation across the web.

## declarativeNetRequest

Loads static rules that strip `X-Frame-Options` and `Content-Security-Policy` on chatgpt.com and chat.openai.com only, so ChatGPT can load in Interviewly’s helper iframe for application-question answering. No other sites are modified.

## declarativeNetRequestWithHostAccess

Required so those ChatGPT iframe rules can change response headers on chatgpt.com / chat.openai.com, which the extension is allowed to access. Not used for other hosts.

## Host permission (`<all_urls>`)

Job applications live on many employer career sites and ATS hosts (Workday, Greenhouse, Lever, Ashby, and others) that cannot be listed in advance. Host access is required to read the listing and fill the form on the page the user opened or that bot apply opened for them. The extension does not scrape the web in the background or collect unrelated browsing. ChatGPT hosts are also in scope for the optional question-answering feature.

## Data usage

![Data usage](data-usage.png)
