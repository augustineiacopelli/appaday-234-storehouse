// The neutral starting point for a new household: 12 spending groups and about 45 categories. All of it can be changed.
const LIST = {
  Home: ['*mortgage|Mortgage or rent', '*property-tax|Property tax', '*home-insurance|Home insurance', 'home-repair|Repairs and upkeep', 'household|Household supplies', 'furnishings|Furniture and appliances'],
  Utilities: ['*power|Electricity', '*gas-heat|Natural gas', '*water|Water and trash', '*internet|Internet', '*phone|Phones'],
  Food: ['groceries|Groceries', 'restaurants|Restaurants'],
  Transportation: ['fuel|Fuel', '*car-payment|Car payment', '*car-insurance|Car insurance', 'car-repair|Service and parts', 'car-fees|Registration and parking'],
  Health: ['medical|Doctor and dentist', 'pharmacy|Pharmacy', '*health-insurance|Health insurance', 'fitness|Fitness'],
  Children: ['*childcare|Child care', '*school|School and tuition', '*activities|Lessons and sports', 'kids-other|Other children\'s costs'],
  Giving: ['*giving|Church and charity', 'gifts|Gifts'],
  Personal: ['clothing|Clothing', 'haircuts|Haircuts and care', 'personal|Personal spending'],
  Fun: ['fun|Outings and hobbies', '*subscriptions|Subscriptions', 'travel|Travel'],
  'Insurance and fees': ['*life-insurance|Life insurance', 'bank-fees|Bank fees and interest', 'professional|Legal and tax help'],
  'Debt and taxes': ['*student-loans|Student loans', 'other-debt|Other debt payments', 'taxes|Income taxes'],
  Other: ['pets|Pets', 'misc|Everything else']
};
const INCOME = ['paycheck-1|Paycheck', 'paycheck-2|Second paycheck', 'side-income|Side income', 'interest|Interest and dividends', 'refunds|Tax refund', 'other-income|Other income'];

// Fixed ids, so a household that starts twice does not end up with two of everything.
export function starter() {
  const out = [];
  Object.keys(LIST).forEach((g, i) => {
    const gid = 'g-' + g.toLowerCase().replace(/[^a-z]+/g, '-');
    out.push({ id: gid, t: 'group', name: g, order: i, del: false });
    LIST[g].forEach((s, k) => { const fixed = s[0] === '*', [id, name] = s.replace('*', '').split('|'); out.push({ id: 'c-' + id, t: 'cat', name, group: gid, kind: 'expense', type: fixed ? 'committed' : 'discretionary', roll: false, order: k, del: false }); });
  });
  INCOME.forEach((s, k) => { const [id, name] = s.split('|'); out.push({ id: 'c-' + id, t: 'cat', name, group: '', kind: 'income', type: '', order: k, del: false }); });
  out.push({ id: 'c-transfer', t: 'cat', name: 'Transfer or card payment', group: '', kind: 'transfer', type: '', order: 0, del: false });
  return out;
}
export const KINDS = { checking: 'Checking', savings: 'Savings', cash: 'Cash', card: 'Credit card', loan: 'Loan or mortgage', investment: 'Investments', retirement: 'Retirement', health: 'Health account', property: 'Property', vehicle: 'Vehicle', other: 'Other' };
// What each type of account usually needs, offered as a starting point when one is added.
export const kindDefaults = kind => ({ owed: kind === 'card' || kind === 'loan', live: kind === 'checking' || kind === 'card', quick: ['checking', 'savings', 'cash'].includes(kind) });
