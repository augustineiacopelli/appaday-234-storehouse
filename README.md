# Storehouse

A full household budget that runs in your browser. It keeps every transaction, the plan, and what you own and owe in one place, for as many years as you like. It stays on your device unless you choose to share it.

**Open it:** https://augustineiacopelli.github.io/appaday-234-storehouse/

**See it first:** https://augustineiacopelli.github.io/appaday-234-storehouse/?sample=1 opens an invented family with three years of history. Nothing to sign up for.

Storehouse is Day 234 of [AppADay](https://augustineiacopelli.github.io/appaday/).

> "Bring the full tithe into the storehouse." Malachi 3:10

| Home | Budget | Accounts | Bills ahead |
|---|---|---|---|
| ![Home](docs/home.png) | ![Budget](docs/budget.png) | ![Accounts](docs/accounts.png) | ![Bills](docs/bills.png) |

*Tested with sample data. See [Limits, and what is not tested](#limits-and-what-is-not-tested) before you rely on it.*

## What it does

- **Imports** CSV, Excel, OFX, QFX and QIF files, PDF statements, screenshots, or rows pasted from a bank's website. It shows what is new before saving, skips repeats, keeps real duplicates, and leaves pending charges until they post.
- **Sorts** new transactions with your own rules, and tells you which rules never match or are hidden behind another.
- **Plans** with fixed monthly costs and flexible shares of income. When life changes you start a new version, and earlier months keep the plan they had. New Year needs no rollover.
- **Tracks** every account, card, loan, house and car. Checking and cards follow your imports. The rest is typed on one quick screen. Net worth adds itself up.
- **Looks ahead** at bills, paychecks, the lowest checking should go, savings goals, and when each debt ends.
- **Finds subscriptions** in your own transactions, on your device: what they add up to, price rises, one company charging twice, and a charge after you cancelled. It shows you how to cancel but cannot do it for you.
- **Draws the picture** on one Charts page: this month against last month, money in and out, where it went, net worth, and checking for the next six weeks.
- **Fits you.** Choose which cards show on Home and Charts and where, pick a theme or your own color, and set light or dark. Each device keeps its own look.
- **Looks back** with a report for every quarter and year, on screen, on paper or by email.
- **Answers questions** with reports by category, person, account or month, to print or save.
- **Splits** one purchase across several categories.
- **Prints** a personal financial statement. Social Security numbers are typed at the moment of printing and never saved, sent or synced.
- **Shares** with a spouse, through a free Firebase project you own (optional).
- **Emails** a report each morning, with a summary written by Claude (optional).

## Who can see your data

- **On this device only**, unless you turn on sharing or the morning email. There is no Storehouse server and no account with us. We cannot see your data, and we cannot recover it.
- **Your passphrase** locks the household on this device. Everything stored in the browser is encrypted with it. Forget it and you need a backup file or a shared copy.
- **If you share**, the data goes to a Firebase project in your own Google account. Only the Google addresses you list can open it. Google stores it encrypted, but it is not end-to-end encrypted: the project's owner can read it in the Firebase console. The passphrase protects the copy on each device, not the shared one.
- **If you use the email**, a script in your own Google account keeps a readable copy of the household in your own Drive.
- **If you use the AI summary**, the figures, the last 28 days of transactions and your list of subscriptions go to Anthropic with your own key. The app shows you exactly what is sent before the first time.
- **If you have Claude read a screenshot or a scanned PDF**, that picture goes to Anthropic with your own key. The app says so each time and sends nothing until you choose Send. Every other import is read on your device.

## Quick start

No account is needed for any of this.

1. Open Storehouse and choose **Start my own**.
2. Name the household and choose a passphrase of at least 10 characters.
3. Follow the card on Home. It walks through the steps below and remembers where you stopped.

Not sure what a field means? Choose the **?** beside it for a short explanation in plain words.

To keep it on your phone, open it there and use **Save to phone**.

## On a computer and on a phone

![Activity on a laptop](docs/laptop.png)

![Charts on a laptop](docs/charts.png)

A computer suits the daily work. The side menu keeps importing, balances and review one click away, each transaction takes one line, and you can drop a bank file anywhere on the page. Press `/` to search and `N` to add a transaction. In a category list, type the first letters and press Tab.

A phone suits a quick look. Home opens on how the month stands, checking and net worth. Everything else works there too.

To see the same household on both, [share it](#share-with-a-spouse), even if you are the only person using it.

## Setup steps

These are the same steps the app shows under Settings, Setup steps. Do them in any order, and skip what you do not need.

1. **Add the people.** So accounts and spending limits can belong to someone.
2. **Add accounts and balances.** Checking and cards first. Add savings, loans and the house for net worth. If the bank shows two balances, use Current (or Posted), not Available, and date it to the newest posted transaction. To see balances for older months too, add one from an old statement on the account's page.
3. **Look over the categories.** A list is already here. Rename, add or remove what does not fit.
4. **Import a bank file.** Look for "download transactions" or "export" on your bank's website. A few months of history makes everything else better. Storehouse remembers each bank's layout.
5. **Make a budget plan.** It can suggest amounts from what you just imported.
6. **Move in from a spreadsheet** (optional). See [Moving from a spreadsheet](#moving-from-a-spreadsheet).
7. **Share with a spouse** (optional). See [Share with a spouse](#share-with-a-spouse).
8. **Turn on the AI summary** (optional). Under Settings, add a Claude key from the [Claude Console](https://console.anthropic.com/). Set a spending limit on it.
9. **Set up the morning email** (optional). See [Email, AI and backups](#email-ai-and-backups).

### Importing from any bank

**A download is best.** CSV, Excel, OFX, QFX and QIF files all work, and the columns can be in any order with any names. Storehouse works out which is which from the headings and from what is in them, shows you, and remembers the layout. If it guesses wrong, say what each column holds. A file that holds several accounts comes apart into one import for each.

**A PDF statement** is read on your device, with a password if it has one. When the statement prints a balance before and after, Storehouse checks that the rows add up to it and says so if they do not.

**No download at all?** Three ways, best first:

1. **Copy the rows from the bank's website** and paste them. A list with a name, a date and an amount on separate lines works, in any order.
2. **Use screenshots.** Choose one or more pictures and Claude reads them with your own key, for a few cents. Overlap them a little when you scroll, and Storehouse joins them and drops the repeats. Crop out account numbers first.
3. **Without a key,** let your device copy the words out of the picture, then paste them. On an iPhone, iPad or Mac, press and hold the words. On Android, use Google Lens. On Windows, use Text actions in the Snipping Tool.

**The dates in the file.** The import page says which days a file covers. When it stops more than a month ago, or well before the newest transaction already in that account, Storehouse says so, because a bank's download page can hand over last year by mistake. That holds for every kind of file and every account.

**Only the recent ones.** Some banks hand over years of transactions every time. **How far back to go**, on the import page and under Settings, leaves out anything older than the last 30, 45, 60 or more days. Storehouse says how many were left out, and can bring them in just once. If you have not imported an account for longer than that, it goes back to where you left off, so no days are skipped.

**Check before you add.** Choose any row to correct it or leave it out. Rows that are hard to read, or that look like something already in that account, are listed first under Worth checking. Pending charges wait until they post. Fine print a bank adds above or below the transactions is listed apart. "Not readable" means a line that may have been a transaction.

### Sorting rules

A rule gives new transactions a category by itself. Open a transaction and choose **Make a rule**, or go to **More > Category rules**. It can look at the words in the description, words that rule it out, the exact amount or a range, money in or out, and the account. Everything you fill in has to match.

That matters when a bank writes only "Transfer" or "Withdrawal" for very different things. Made from a line like that, a rule starts with its amount, direction and account filled in. The form shows what the rule matches before you save it. A new rule is placed behind any that cover a special case of it, so a general rule does not take over from a precise one.

### Taking something back

Changing 20 or more transactions at once asks first, and says how many already had another category. If something still goes wrong, **More > Recent changes** lists what was changed on this device, even after closing the app. **Take it back** undoes one change and leaves everything you did since then alone. The oldest entries are dropped after a few hundred changes.

### The right account

Two accounts at one bank often send files that look the same. Storehouse compares the file with what each account already has, the same amounts on the same days and any balance that agrees, and picks an account only when one clearly fits. Otherwise it asks. If you choose an account whose own transactions on those days do not match, it says so before anything is added, and names the one that does match.

**Several files at once.** Choose or drop all of them together. They come up as one list, each with its own account to pick, what is new in it, and a warning when it does not look like that account. One button adds them all. A file that still needs an answer waits in the list, and files that overlap add each transaction once.

Added to the wrong account anyway? **Import** lists the last few imports. **Undo this import** takes out everything it added and puts back any balance it replaced.

### The same thing twice

Repeats in a file are skipped. So is a transaction the bank now words differently, when the day, the amount and the account are the same and either one description is the other cut short or the bank's running balance after both is the same. The import page lists those, and can add one anyway. Two purchases of the same amount on one day still count as two.

If copies are already here, **Review** says so and shows each pair. The one with more filled in stays, you can choose the other one, or say they really are two. Nothing goes until you choose **Remove**, Undo brings it back, and a removed copy does not return with the next import.

### Balances from a picture

**Accounts > From a picture** reads account balances from screenshots, to add accounts or update the ones you have. The same choice is on **Enter balances**. It saves the most work when one page lists several accounts. For one or two, typing is quicker.

It uses your own Claude key, and the app says what is sent and waits for you to choose Send. You then see each figure beside the picture and say which account it goes to. Storehouse prefers a Current balance over an Available one, says when only an older or available figure was showing, and shows how far each balance moves from what it had. Nothing is saved until you choose Save, and Undo takes it back. An account's last digits are shown to tell two alike accounts apart, and are never saved.

### The daily update

The first time you unlock Storehouse each day, one list shows every open account: the ones that want a bank file, and the ones that want a balance. Drop files on it one at a time or together. Storehouse works out which account each one is for, and asks when it cannot tell. Type the balances you have.

**Done for today** saves it all at once. Anything left empty is skipped, and the list stays away until tomorrow, for everyone who shares the household. **Not now** only closes it: it comes back the next time you unlock, and Home has a button for it. Nothing is saved until you choose Done.

**Screenshots work here too.** Drop, choose or paste them. The list says what is sent and waits for **Send and read**, unless you tick the box to stop asking on that device. Claude reads them with your own key. Transactions go to an account for you to check, and a balance goes in that account's box. When a few of the transactions are already in one of your accounts, Storehouse picks that account and says how many matched, so leave some older ones in the picture. This works for PDFs and pasted lists too. Otherwise it goes by the names printed on the screen, never by the digits, and asks when it is not sure.

**Arrange or hide** changes the order of the accounts and how often each one is asked for: every day, once a week, every two weeks, once a month, every three months, or never. The time counts from the account's last update, and **Skip this time** waits for the next one. Turn the whole thing off under Settings.

**Weekends and holidays.** An account is asked for only when its bank or market was open on the day of its last update or any day since, up to yesterday. So Friday's activity is asked for on Saturday, and once you have it, that account rests until Tuesday. One you missed keeps asking. Checking and savings follow the Federal Reserve's holidays. Investments and retirement follow the New York Stock Exchange's. A health account rests only when both are closed. Cards, loans, cash and everything else are asked for as usual. These are US calendars: to turn this off, use Settings.

### Days you skip

Nothing has to be done every day. Download from the last day you imported, or earlier: repeats are skipped. If a download begins after the newest transaction already in that account, Storehouse says which days may be missing, and is certain when the bank's file has a running balance. Once the newest transaction is five days old, Home and the email say that later spending is not counted yet. A balance you type stands until you enter a newer one.

**Which balances need typing?** None, for an account you import, once it has started from one right balance. Checking and savings files usually carry the bank's own running balance, and Storehouse uses it. Cards rarely do, so theirs is worked out from the transactions: the import page says what it comes to, and **The bank says something else** sets it right. Type a balance now and then for loans, investments, property and anything you do not import, since interest and market value never show up as transactions.

**A day the bank had not finished.** Banks add charges to a day after you looked. When the first import after typing a balance brings some dated that same day, Storehouse shows both possible figures once and you pick the one on the bank's page. After that, later arrivals for that day are added by themselves, and older history never moves today's balance.

**Older gaps.** Where the running balance does not carry on from one day to the next, transactions are missing in between. **Review** and the account's page list those days and the amount. Import a file that reaches back that far, and Storehouse brings in the rows that add up exactly to a gap, even when they are older than the days you asked for.

### Adding, closing and deleting accounts

Open **Accounts** and choose **Add**. To change one, tap it and choose **Edit**. An account you no longer have should be **closed**: it leaves the entry screens and stops counting from that day, and its history stays. **Delete** is only for one added by mistake, so it is offered only when the account has no transactions.

### Interest rates

Each account has a place for its yearly rate: the APR on what you owe, and the APY on what your bank pays you. **More > Interest rates** lines them up, highest first, with about how much each one earns or costs in a year. Tick **We pay this card off every month** on a card you never carry a balance on, and it counts as no interest. Moving in from a spreadsheet picks up a rate written into an account's name, such as "(4.00% APY)".

The rates also go to Claude with the AI summary, so its suggestions can weigh a costly debt against savings that earn little. These are estimates and general ideas, not professional financial advice.

## Share with a spouse

Plan on 15 to 20 minutes, once, on a computer. In Storehouse open **Settings, Sharing** and follow along. It checks each step.

1. **Create a project.** At [console.firebase.google.com](https://console.firebase.google.com/) choose Create a project and give it any name. Turn Google Analytics off. Stay on the free Spark plan, which never asks for a card.
2. **Turn on Google sign-in.** In the menu on the left, open Security, then Authentication. Choose Get started, pick Google and turn it on. Then under Settings, Authorized domains, add the address Storehouse shows you.
3. **Create the database.** In the menu, open Databases & Storage, then Firestore, and choose Create database. Pick Standard edition, the location nearest you, and **production mode**. The location cannot be changed later.
4. **Paste the settings.** In the menu, open Settings (the gear), then the project settings. Under Your apps, add a web app (the `</>` button). Copy the block that starts with `firebaseConfig` into Storehouse. These settings are not secret. The rules are what keep people out.
5. **List who may open it.** One Google address on each line. Include your own.
6. **Publish the rules.** Storehouse writes them with your addresses filled in. Open Firestore, choose its Rules tab, replace everything there, and choose Publish. If a link lands on Project Overview, choose Firestore in the menu, under Project shortcuts or Databases & Storage.
7. **Run the three tests.** Nobody signed in must be refused, you must be let in, and a Google account that is not on the list must be refused. Nothing is uploaded until all three pass.
8. **Add the other devices.** See below.

### Adding a phone, a computer or a person

Once sharing is on, **Settings, Sharing** shows a QR code to scan. **Email invite** opens a filled-in message in your own mail app, and the link can also be copied or shared. Your own second device joins the same way as another person's. Each device chooses a passphrase of its own and signs in with an approved Google account. The QR code is drawn on your device. The invite holds only the Firebase project's settings, never a passphrase, and does not let anyone in by itself.

**On an iPhone or iPad, add Storehouse to the Home Screen before joining.** Apple keeps a Home Screen app's data apart from Safari's, and a scanned link always opens in the browser. The join page walks through it: copy the invite, add Storehouse to the Home Screen, open it from the icon, choose **Join my household**, and paste. To use it only in Safari, join right there.

Your Claude key, colors and card layout stay on each device, so set those again on a new one.

**What it costs.** Firebase's free plan allows 20,000 saved changes and 50,000 reads a day. A normal day uses a few hundred. A first upload of more than 20,000 records pauses at the limit and carries on the next day by itself.

**Removing someone.** Change the list, publish the new rules, and run the tests again. They are refused from then on, but keep what their device already has.

## How the Firebase link works

For the curious, and for anyone who wants to build on it.

- **Records.** The household is a flat list of small records: a transaction, an account, a category, a plan. Each is one document at `households/main/records/{id}`. Money is whole cents. Dates are plain text such as `2026-12-27`, so no time zone can move them.
- **Changes.** An edit sends only the fields that changed. If one person sets a category while the other adds a note to the same purchase, both are kept. If both change the same field, the later one stands. Removing something marks it removed, so the other phone hears about it.
- **Outbox.** A change is saved on the device first, then sent. Offline edits wait in an encrypted outbox and go out when there is a connection.
- **Reading.** Each device asks only for records changed since it last looked, so a normal check reads a handful.
- **Rules.** [`rules/firestore.rules`](rules/firestore.rules) allows only verified Google sign-ins on your list, makes the server stamp the time and the person on every change, and refuses everything else. `tests/rules.test.mjs` proves this on Google's own emulator.
- **No Firebase library after sign-in.** Google's library loads once, for the sign-in window. After that Storehouse speaks to Firestore's plain web interface with `fetch`, which keeps the app small and leaves nothing to go out of date.

## Email, AI and backups

A small script in your own Google account sends the report each morning, even if nobody opened the app, and keeps dated backups in your Drive. In Storehouse open **Settings, Morning email**.

1. **Make the script.** Choose Copy the script, open [Apps Script](https://script.google.com/home/projects/create), delete what is there, paste, and save.
2. **Run setup once.** Choose `setup` at the top and press Run. Google asks for permission to send mail as you, keep files in Drive, and run each day. Because you made the script yourself, Google says it is not verified. Choose Advanced, then go on. The log then shows your passphrase.
3. **Deploy it.** Choose Deploy, New deployment, Web app. Set Execute as to **Me** and Who has access to **Anyone**. The passphrase is what keeps others out. Copy the link.
4. **Connect.** Paste the link and the passphrase into Storehouse. The first backup is saved right away.
5. **For the AI summary**, open the script's Project settings and add a script property named `ANTHROPIC_API_KEY`.

**Where the money is.** The email lists accounts under the same headings as your Accounts page, largest first under each. A long list ends with the smaller ones added together, and accounts at zero are left out. To move an account, change its heading on the Accounts page.

**Quarter and year reports.** When a quarter or a year is over, a second email says how it went: what came in, what was spent against the plan, what changed most, the largest one-time purchases and net worth. It waits until your imports reach past the last day, ten days at most. In January you get two, one for the 4th quarter and one for the year. Each goes out once. Turn it off under **Settings, Morning email**, or open any quarter or year yourself under **Reports**.

**It starts in trial.** Until you choose **Switch to daily email for everyone**, the report goes only to the Google account that owns the script, whoever is listed.

**Backups kept:** the last 30 days, the last one of each month for a year, and the last one of every year.

**When Storehouse updates the script,** copy it again under **Settings, Morning email, Update the script**, paste it over the old one, then choose Deploy, Manage deployments, Edit, New version. The link stays the same.

**Task Manager (optional).** Two more script properties, `TASKS_URL` and `TASKS_PASS`, send Claude's suggested actions to an AppADay Task Manager list. It skips advice that is already there in other words. It adds nothing during the trial.

## Backup and restore

**Settings, Backup and export** saves one file with everything in it. The file is readable by anyone who has it, so keep it somewhere private. It leaves out your email script's link and passphrase. The same screen saves transactions as CSV or a full Excel workbook.

To restore, choose **Restore a backup** on the first screen of a new device, or in Settings to replace what is here. If you share, a restore replaces it for everyone.

## Moving from a spreadsheet

Storehouse reads Excel files. In Google Sheets, choose File, Download, Microsoft Excel. It works from that copy and never changes the original.

1. Open **More, Move in from a spreadsheet** and choose the file. Add earlier years as separate files if you have them.
2. Say what each tab holds. Storehouse guesses first. It understands transactions, balances, net worth by date, paychecks, category lists, budget plans, rules, spending limits and notes. Only the tabs you choose are read.
3. Match the account names. A spreadsheet often calls one account two names. If you already added an account by hand, choose it under Already in Storehouse so you do not get a second one; Storehouse points out names that look alike. Account numbers and vehicle numbers are trimmed from the names.
4. Look over what will be added, then move it in. One tap undoes it.

**Run both for a while.** Under **More, Compare with a spreadsheet**, choose a fresh download. Storehouse lines up every transaction, category, balance and net worth figure as of the spreadsheet's own date, says why a figure differs when it knows, and lists what it cannot explain. It can also add what only the spreadsheet has.

**Save the map file** if you want to repeat this. It remembers what each tab and column holds. It contains your account names, so keep it private.

## Troubleshooting

| What you see | What to do |
|---|---|
| "Storehouse is open in another tab" | Only one tab can have it at a time. Choose Use it here. |
| The sign-in window closes or never opens | Allow pop-ups for this site. On an iPhone, sign in from Safari first. |
| Google says the domain is not authorized | Add the address Storehouse shows to Authentication, Settings, Authorized domains. |
| "is not on the approved list" | Add the address in Settings, Sharing, publish the new rules, and wait a minute. |
| A test says a stranger got in | Paste the rules again and choose Publish. Nothing has been uploaded. |
| "used up today's free amount" | Changes are safe on the device and go out tomorrow. |
| The email script answers "not like the Storehouse script" | Deploy it again with Who has access set to Anyone. |
| No email arrived | Look for a message with the reason. Then open Settings, Morning email and send a test. |
| A balance is off | Open the account and add a typed balance from a statement. Later figures follow from it. |

## Code map

Plain JavaScript modules, with no framework, no build step and nothing to install. After changing a file in `js/` or `css/`, run `node tools/stamp.mjs`. It gives each file an address that changes with its contents, so a browser never mixes old and new files after an update.

| Folder | What is in it |
|---|---|
| `js/core` | All the money rules. No page, no network. The app and the email script both use it. |
| `js/data` | The encrypted store, sign-in, sync, and the link to the email script. |
| `js/ui` | One file for each group of screens. |
| `rules` | The Firestore rules, with a slot for your addresses. |
| `worker` | `worker.js` is the source. `Code.gs` is made from it and `js/core` by `node tools/make-worker.mjs`. |
| `sample` | The invented Harper household. |
| `tests` | See below. |

**To add a field to a record,** write it where it is entered and treat a missing value as its default. No migration is needed. To change what a field means, raise `SCHEMA` in `js/data/schema.js`, add a step beside it, and add a test. Older apps then ask to be refreshed instead of misreading the data.

**To run the tests** (Node 22 or later):

```
npm test                                   core, data, move-in, worker, README
node tests/e2e.mjs path/to/playwright      the whole app in Chrome
node tests/rules.test.mjs firestore.jar    the rules and two-device sync, on Google's Firestore emulator
```

**To run your own copy,** fork the repository and turn on GitHub Pages. Change `APP_URL` in `worker/worker.js` and run `node tools/make-worker.mjs`.

## Limits, and what is not tested

- Storehouse does not connect to banks. You download a file and import it.
- One household for each browser. One currency, US dollars.
- Every AppADay app shares one web address, which is why the household is encrypted with your passphrase.
- Clearing the browser's data removes the household from that device. Save a backup, or share it.
- Tested so far in Chrome with sample data, and against Google's Firestore emulator and stand-ins for Apps Script. Not yet tested: Google sign-in on a real iPhone, two real phones, the script on a real Google account, the email in real inboxes, Claude reading a real screenshot of transactions or balances, PDF statements from real banks, and Safari.
- It is a tool for keeping track, not financial advice.
