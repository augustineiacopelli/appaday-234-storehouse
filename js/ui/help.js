// What the "?" beside a field says. Written for someone who has never kept a budget: what it is, then what to choose.
// Every screen takes its words from here, so they are easy to read through and to correct in one place.
export const HELP = {
  acct: {
    name: 'What you call this account at home, like "Family checking" or "Blue card". Use a name you will recognize in a list. Leave out the account number.',
    kind: 'Pick the closest match. The choice sets the tick boxes below the way most people want them, and you can still change any of them.',
    person: 'Pick a name if the account belongs to one person. Leave it on Shared if you both use it. This only helps you sort and filter. It does not change who can see the account.',
    open: 'Banks often show two. Current, also called Posted or Ledger, counts only what has gone through. Available also takes out pending charges. Use Current, because Storehouse counts a pending charge when it posts, and with Available it would be taken out twice. For a card or a loan, type what you owe with no minus sign. You can leave this empty and add it later.',
    date: 'Storehouse takes this balance as the end of that day, and moves it only for transactions dated later. If you pick today, a pending charge that posts with an earlier date would be missed. You can still import older months. To see balances for those months too, add one from an old statement later, on the account\'s own page.',
    late: 'Banks often add more charges to a day after you looked. Storehouse cannot tell whether the balance you typed already had these in it. The figure that matches the bank settles it, and later imports carry on from there by themselves.',
    owed: 'Tick this for credit cards, loans and mortgages. The balance is then subtracted from your net worth. Leave it empty for money or things you own.',
    daily: 'The daily update lists the accounts that want a file or a new balance. Untick this for one you rarely update, like a house or a retirement plan.',
    live: 'Ticked: the balance moves by itself as you import this account\'s transactions. That suits checking and credit cards. Not ticked: you type a new balance now and then. That suits savings, retirement and the house.',
    quick: 'Quick cash is money you could spend this week, like checking and savings. Leave this empty for retirement accounts, a house, a car, or money you do not want to count on.',
    counts: 'Net worth is everything you own minus everything you owe. Leave this ticked for nearly every account. Take the tick away for one you only want to watch, such as money you hold for someone else.',
    rate: 'For money you owe, this is what it costs you: the yearly rate on the statement, marked APR. For savings and checking, it is what the bank pays you, marked APY. Type 4.1 for 4.1%. Storehouse uses it to compare your accounts and to plan paying off debt. Rates change, so check it now and then.',
    full: 'Tick this if you pay the whole statement each month, because then the card charges no interest on purchases. Leave it empty if you carry a balance from month to month.',
    payment: 'The least you have to pay each month. The debt payoff page uses it to work out when you will be done.',
    limit: 'The most the card lets you owe. It is only shown beside the account, as a reminder.',
    group: 'Accounts with the same heading are listed and added up together, like "Kids" or "House". Pick one you already use, or make a new one. Same as the account type is right for most.',
    heading: 'The words to show above these accounts, like "Kids". It joins the list, so you can pick it for the next account.',
    closed: 'The day the account ended. It stops counting from that day, and everything before it stays as it was.',
    worth: 'Everything you own minus everything you owe. It goes up when you save or pay down a debt.',
    cash: 'The accounts you marked as quick cash, added together. It is the money you could get to this week.',
    milestones: 'Amounts you would like your net worth to reach, like 100,000. Storehouse looks at your last 12 months and works out the day you would get there at that pace.',
    gaps: 'Each row of the bank\'s file says what the balance was after it. When the balance at the start of one day is not what it was at the end of the day before, a transaction in between is missing, or one is counted twice. The amount is what the balance moved without a transaction to explain it.',
    entry: 'The day these balances were true. Today is right if you are reading them from your bank now. For figures from a statement, use the statement\'s date.',
    entryLive: 'Accounts that follow your imports normally look after themselves. Tick this if one has drifted from what the bank says and you want to set it right.'
  },
  cat: {
    kind: 'Spending is money that leaves for good. Income is money that arrives. The third choice is for moving money between your own accounts, such as paying off a card or topping up savings. It is not counted as spending or income.',
    group: 'A group is a heading that holds several categories, like Food for Groceries and Restaurants. The budget shows a total for each group.',
    type: 'Committed is for costs that are about the same each month, like rent or insurance. You plan them in dollars. Flexible is for costs you can turn up or down, like groceries or fun. You plan them as a percent of your income.',
    roll: 'Ticked: what you do not spend this month is added to next month, and what you overspend is taken away. It suits costs that come in lumps, like car repairs or gifts. Not ticked: every month starts fresh.',
    order: 'Where it sits in the list. 1 comes before 2.'
  },
  plan: {
    start: 'The first day this plan counts. For your first plan, January 1 is a good choice, because the whole year can then be compared with it. When life changes, make a new version that starts later.',
    income: 'What lands in your accounts in a whole year, after taxes and deductions. If you are paid every two weeks, multiply one paycheck by 26. Twice a month, multiply by 24.',
    surplus: 'How much of the year\'s income you want left over for savings instead of spending. It can be zero for now.',
    lines: 'Give every category its share. Committed ones, like rent, take dollars a month. Flexible ones, like groceries, take a percent of your income, so 10 means ten cents of each dollar. Suggest fills in an amount from what you really spent. The line near the top tells you when it all adds up.',
    full: 'Ticked: on the 1st, the whole month\'s rent and other committed costs count as planned at once. This is what most people want, since those bills often come early. Not ticked: on the 10th, only about a third of them counts so far.',
    table: 'Each line compares what you spent with what the plan allows up to today. Left means there is room. Over, in red, means you are past it. Flexible costs grow a little each day, so early in the month the allowance is small. Choose a line to see the purchases in it.'
  },
  bill: {
    next: 'One real date it is due, such as the next one. Storehouse counts forward from it by how often it comes, so you never enter it again.',
    until: 'Only for something that ends, like a loan\'s last payment. Leave it empty if it goes on.',
    acct: 'The account the money leaves or arrives in. The forecast above follows your main checking account.',
    cat: 'Optional. It is the category this usually falls in.',
    everyday: 'What a normal day costs besides bills: groceries, fuel, lunch. The forecast takes this off each day so it does not look too hopeful. Leave it empty and Storehouse uses your own average.',
    forecast: 'A look ahead at your main checking account. It starts from today\'s balance, adds paychecks, and takes away bills and everyday spending. It is an estimate, and it is only as good as the bills and paychecks you have entered.'
  },
  goal: {
    by: 'When you would like to have it. With a date, Storehouse works out how much to put away each month. Leave it empty if there is no hurry.',
    acct: 'If the money for this goal sits in an account of its own, choose it and progress updates by itself. If it is mixed with other money, choose "No account of its own" and type what you have saved.'
  },
  debt: {
    how: 'Any extra money goes to one debt at a time. Highest rate costs you the least interest overall. Smallest finishes one debt soonest, which many people find encouraging. My order lets you decide.',
    extra: 'Anything you could pay each month beyond the regular payments. Try a few amounts to see how much time and interest each one saves. Nothing is moved or paid from here.'
  },
  set: {
    tolerance: 'How close your plan has to come to your income to be called balanced. At 100, a plan that is $80 off still counts. Most people can leave it alone.',
    big: 'Money coming in that is at least this much, and is not marked as income, goes on your Review list in case it was sorted wrongly. A large refund is an example.',
    lock: 'When you switch to another app or tab for this long, Storehouse closes and asks for your passphrase. A shorter time is safer on a shared computer.',
    email: 'The Google address this person signs in with. It is used only if you share the household or send the morning email. Storehouse does not write to anyone by itself.'
  },
  rule: {
    pattern: 'Words the bank puts in the description, like "shell oil". Capital letters do not matter. Shorter catches more, so leave out store numbers and dates.',
    match: '"Contains" is right nearly every time: it matches if your words are anywhere in the description. "Starts with" and "Is exactly" are stricter. A pattern (regex) is for people who already know what that is.',
    not: 'Leaves out anything whose description has these words. For example, look for "costco" but not "gas". Put a comma between several.',
    size: 'Some banks write only "Transfer" or "Withdrawal" for everything, and the amount is what tells them apart. "Exactly" suits a payment that is always the same. "In a range" suits one that changes a little.',
    way: 'Money out is a purchase or a payment you made. Money in is a deposit, a refund or a payment you received.',
    acct: 'Choose one if this only holds for a certain account. The same words can mean something else at another bank.',
    order: 'If two rules fit the same purchase, the lower number wins. A new rule is placed for you, behind any that cover a special case of it. So "costco gas" stays ahead of "costco".',
    on: 'Take the tick away to pause the rule without losing it.',
    run: 'Fill empty categories only touches transactions that have none. Check every category also looks at ones that are already sorted and may suggest a change. Both show you a list first.'
  },
  flag: {
    list: 'Words from the bank\'s descriptions, one on each line, like "coffee" and then "espresso". Every purchase that matches is added up over the last 28 days.',
    yellow: 'An early warning, lower than the limit. Leave it empty if you only want to hear about the limit itself.',
    red: 'The most you want to spend on this in 28 days. Past it, Home and the morning email say so. Nothing is blocked.'
  },
  txn: {
    cat: 'What the money was for. If you leave it empty, your rules may fill it in, or it goes on the Review list for later.',
    ok: 'Review points out things that look odd, like two purchases of the same amount on one day. Tick this once you have checked that it is fine.'
  },
  pay: {
    gross: 'Your pay before anything is taken out. It is on the pay stub.',
    net: 'What actually reached your bank account.',
    list: 'Copy these from the pay stub: a name, a space, then the amount. Taxes, health insurance and retirement all go here. Together they should explain the gap between gross and take-home.'
  },
  note: { text: 'Write it as you would tell a friend, like "We are paying for braces until May". It is sent to Claude only when a summary is written. Leave out account numbers.' },
  recap: {
    period: 'Pick a quarter (three months) or a whole year. One that is still going is marked "so far", and is compared with the same number of days of the earlier one.'
  },
  report: {
    rows: 'What each line of the report stands for. Choose Category to see where money went, or a different choice to split it another way.',
    cols: 'Splits the figures sideways, for example one column for each month. Total only keeps it to a single figure on each line.',
    show: 'Spending is money out, less refunds. Income is money in. Income less spending shows what was left over.'
  },
  email: {
    url: 'Google shows this after you choose Deploy in Apps Script. It is long, starts with https://script.google.com and ends with /exec.',
    pass: 'The script made this up when you ran setup. It is in the log at the bottom of the Apps Script page. It is a different one from the passphrase that opens Storehouse.',
    to: 'Everyone who should get the email. During the trial it still goes only to you, so it is safe to fill this in early.',
    ai: 'A few sentences from Claude at the top of the email about what matters. It costs a cent or two each day, on your own Claude key.',
    recaps: 'A second email a few days after a quarter or a year ends, once your imports reach past its last day. It waits ten days at most. During the trial it goes only to you.'
  },
  start: {
    household: 'The name at the top of the page, like "The Harper household". Only you see it, and you can change it at any time.',
    me: 'So that accounts and paychecks can be marked as yours. A first name is enough. You can add other people later.',
    pass: 'It works like the key to a safe. Storehouse asks for it each time you open it on this device. Pick a short sentence that you will remember and others would not guess, and write it down somewhere safe.',
    invite: 'The first person finds it in their own Storehouse, under Settings, Sharing. It is a long link. Paste all of it.'
  },
  shot: { to: 'Where this figure is saved. Choose an account you already have to give it a new balance, add it as a new account, or leave it out.' },
  imp: {
    fill: 'Some earlier days here have transactions missing. The bank\'s running balance shows it, and shows how much. These rows of the file make up exactly that amount, so they are brought in even though they are older than you asked for.',
    days: 'Many banks hand over years of transactions at once. Pick how far back to go, and older ones are left out. If you have not imported an account for longer than that, it goes back to where you left off, so no days are lost. Your choice is kept for every import.',
    acct: 'Choose the account these transactions came from, at the bank. If it is not in the list, add it under Accounts first.',
    columns: 'Every bank arranges its file differently. Look at the sample rows, and pick what each column holds from the list above it. A date, a description and an amount are enough. Set anything you do not need to Skip.',
    dates: 'Look at a date in the sample rows. If 3/14 means March 14, choose Month first. In the United States that is nearly always right.',
    sign: 'Find a purchase in the sample rows. If its amount has a minus sign, choose Negative numbers. If it has none, choose Positive numbers. Check that "Money out" looks right before you add them.'
  },
  move: {
    tabs: 'A tab is one of the sheets along the bottom of your spreadsheet. For each one, choose what it holds, or leave it out. If you are not sure about a tab, leave it out. You can run this again later.',
    header: 'The row of the spreadsheet with the column names, like Date and Amount. Count from the top, starting at 1.',
    accounts: 'For each name in the spreadsheet, say where it belongs. If you already added the account here, choose it under "Already in Storehouse", so that you do not end up with two. Otherwise choose its type and it is added for you.'
  }
};
