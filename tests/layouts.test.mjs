// Column layouts modelled on what banks and money apps hand out, all with invented rows. Each must be understood with no help.
import * as I from '../js/core/import.js';
import { done, eq, t } from './lib.mjs';

const read = (src, owed) => { const r = I.readBankText(src); if (r.kind !== 'table') return r.statements.flatMap(s => s.rows); return I.tableRows(r.table.rows, I.guessFormat(r.table, owed, '2026-12-20')).rows; };
const brief = rows => rows.map(r => [r.date, r.desc, r.amt, ...(r.pending ? ['pending'] : [])]);
const A = ['2026-12-01', 'CORNER SHOP', -1250], B = ['2026-12-02', 'PAYROLL', 150000], P = ['2026-12-02', 'PAYMENT', 5000];
const LAYOUTS = {
  'type word, posting date, signed amount, balance': ['Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nCREDIT,12/02/2026,"PAYROLL",1500.00,ACH_CREDIT,2487.50,,\nDEBIT,12/01/2026,"CORNER SHOP",-12.50,DEBIT_CARD,987.50,,', [A, B]],
  'card with transaction and post dates': ['Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n11/30/2026,12/01/2026,CORNER SHOP,Food,Sale,-12.50,\n12/01/2026,12/02/2026,PAYMENT,,Payment,50.00,', [A, P], true],
  'summary lines above the table': ['Description,,Summary Amt.\nBeginning balance as of 12/01/2026,,"1,000.00"\nTotal credits,,"1,500.00"\nEnding balance as of 12/02/2026,,"2,487.50"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance as of 12/01/2026,,"1,000.00"\n12/01/2026,"CORNER SHOP","-12.50","987.50"\n12/02/2026,"PAYROLL","1,500.00","2,487.50"', [A, B]],
  'card with payee and address': ['Posted Date,Reference Number,Payee,Address,Amount\n12/01/2026,24000000000000000000001,"CORNER SHOP","OMAHA NE ",-12.50\n12/02/2026,24000000000000000000002,"PAYMENT","",50.00', [A, P], true],
  'no header, with a star column': ['"12/02/2026","1500.00","*","","PAYROLL"\n"12/01/2026","-12.50","*","","CORNER SHOP"', [A, B]],
  'status first, then debit and credit': ['Status,Date,Description,Debit,Credit\nCleared,12/02/2026,"PAYMENT",,-50.00\nCleared,12/01/2026,"CORNER SHOP",12.50,', [A, P], true],
  'card number, debit and credit': ['Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-11-30,2026-12-01,1234,CORNER SHOP,Dining,12.50,\n2026-12-01,2026-12-02,1234,PAYMENT,Payment/Credit,,50.00', [A, P], true],
  'amounts with no sign, and a debit or credit word': ['Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance\n1234,PAYROLL,12/02/26,Credit,1500,2487.5\n1234,CORNER SHOP,12/01/26,Debit,12.5,987.5', [A, B]],
  'card where purchases are plain numbers': ['Date,Description,Amount\n12/02/2026,PAYMENT,-50.00\n12/01/2026,CORNER SHOP,12.50\n12/01/2026,CORNER SHOP,12.50', [A, A, P], true],
  'card with cardholder names': ['Date,Receipt,Description,Card Member,Account #,Amount\n12/02/2026,,PAYMENT,PAT DOE,-01001,-50.00\n12/01/2026,,CORNER SHOP,PAT DOE,-01001,12.50\n12/01/2026,,CORNER SHOP,PAT DOE,-01001,12.50', [A, A, P], true],
  'shortened words': ['Trans. Date,Post Date,Description,Amount,Category\n11/30/2026,12/01/2026,CORNER SHOP,12.50,Merchandise\n11/30/2026,12/01/2026,CORNER SHOP,12.50,Merchandise\n12/02/2026,12/02/2026,PAYMENT,-50.00,Payments and Credits', [A, A, P], true],
  'a transaction word beside a name': ['"Date","Transaction","Name","Memo","Amount"\n"2026-12-02","CREDIT","PAYROLL","Download from bank.","1500.00"\n"2026-12-01","DEBIT","CORNER SHOP","Web Pmt","-12.50"', [A, B]],
  'withdrawals and deposits with dollar signs': ['Date,Description,Withdrawals,Deposits,Balance\n12/02/2026,PAYROLL,,"$1,500.00","$2,487.50"\n12/01/2026,CORNER SHOP,$12.50,,$987.50', [A, B]],
  'date and time apart': ['Date, Time, Amount, Type, Description\n2026-12-02,08:15:00,1500.00,Deposit,PAYROLL\n2026-12-01,10:30:11,-12.50,Withdrawal,CORNER SHOP', [A, B]],
  'words run together': ['"Date","Status","Type","CheckNumber","Description","Withdrawal","Deposit","RunningBalance"\n"12/02/2026","Posted","ACH","","PAYROLL","","$1,500.00","$2,487.50"\n"12/01/2026","Posted","VISA","","CORNER SHOP","$12.50","","$987.50"', [A, B]],
  'original description, category and status': ['Date,Description,Original Description,Category,Amount,Status\n2026-12-02,"PAYROLL","PAYROLL ACH","Paycheck",1500.00,Posted\n2026-12-01,"CORNER SHOP","CORNER SHOP #1","Food",-12.50,Posted\n2026-12-03,"LATER","LATER","Food",-1.00,Pending', [A, B, ['2026-12-03', 'LATER', -100, 'pending']]],
  'a debit or credit indicator': ['Posting Date,Transaction Date,Amount,Credit Debit Indicator,type,Type Group,Reference,Description,Category,Check Serial Number\n12/02/2026,12/02/2026,1500,Credit,ACH,ACH,1,PAYROLL,Income,\n12/01/2026,11/30/2026,12.5,Debit,POS,POS,2,CORNER SHOP,Food,', [A, B]],
  'account and routing numbers': ['Date,Bank RTN,Account Number,Transaction Type,Description,Debit,Credit,Check Number,Account Running Balance\n2026-12-02,011000000,1234567890,CREDIT,PAYROLL,,1500,,2487.5\n2026-12-01,011000000,1234567890,DEBIT,CORNER SHOP,12.5,,,987.5', [A, B]],
  'money app with a note and signs set apart': ['Account Statement - (@pat) ,,,,,,,,,\nAccount Activity,,,,,,,,,\n,ID,Datetime,Type,Status,Note,From,To,Amount (total),Funding Source\n,,,,,,,,,\n,3001,2026-12-01T10:00:00,Payment,Complete,CORNER SHOP,Pat,Shop,- $12.50,Balance\n,3002,2026-12-02T11:00:00,Payment,Complete,PAYROLL,Boss,Pat,"+ $1,500.00",\n,3003,2026-12-03T11:00:00,Standard Transfer,Issued,,,,- $20.00,', [A, B, ['2026-12-03', 'Standard Transfer', -2000]]],
  'gross, fee and net': ['"Date","Time","TimeZone","Name","Type","Status","Currency","Gross","Fee","Net","Balance"\n"12/01/2026","10:00:00","CST","CORNER SHOP","Express Checkout Payment","Completed","USD","-12.50","0.00","-12.50","0.00"\n"12/02/2026","10:00:00","CST","PAYROLL","General Payment","Completed","USD","1,530.00","-30.00","1,500.00","1,500.00"', [A, B]],
  'clearing date and a merchant': ['Transaction Date,Clearing Date,Description,Merchant,Category,Type,Amount (USD),Purchased By\n11/30/2026,12/01/2026,"CORNER SHOP","Corner","Grocery","Purchase","12.50","Pat"\n11/30/2026,12/01/2026,"CORNER SHOP","Corner","Grocery","Purchase","12.50","Pat"\n12/02/2026,12/02/2026,"PAYMENT","Bank","Payment","Payment","-50.00","Pat"', [A, A, P], true],
  'fee, net amount and names': ['Transaction ID,Date,Transaction Type,Currency,Amount,Fee,Net Amount,Asset Type,Status,Notes,Name of sender/receiver,Account\nab1,2026-12-01 10:00:00 CST,Cash Card,USD,-$12.50,$0,-$12.50,,COMPLETE,CORNER SHOP,,Card\nab2,2026-12-02 10:00:00 CST,Received,USD,"$1,500.00",$0,"$1,500.00",,COMPLETE,PAYROLL,Boss,Bank', [A, B]],
  'current balance': ['Date,Description,Type,Amount,Current balance,Status\n2026-12-02,PAYROLL,DIRECT_DEPOSIT,1500.00,2487.50,Posted\n2026-12-01,CORNER SHOP,DEBIT_CARD,-12.50,987.50,Posted', [A, B]],
  'budget app with a transaction type': ['"Date","Description","Original Description","Amount","Transaction Type","Category","Account Name","Labels","Notes"\n"12/02/2026","PAYROLL","PAYROLL X","1500.00","credit","Paycheck","Checking","",""\n"12/01/2026","CORNER SHOP","SHOP X","12.50","debit","Groceries","Checking","",""', [A, B]],
  'budget app with original statement': ['Date,Merchant,Category,Account,Original Statement,Notes,Amount,Tags\n2026-12-02,PAYROLL,Paychecks,Checking,PAYROLL X,,1500.00,\n2026-12-01,CORNER SHOP,Groceries,Checking,SHOP X,,-12.50,', [A, B]],
  'outflow and inflow': ['"Account","Flag","Date","Payee","Category Group/Category","Category Group","Category","Memo","Outflow","Inflow","Cleared"\n"Checking","","12/02/2026","PAYROLL","Inflow","","","",$0.00,$1500.00,"Cleared"\n"Checking","","12/01/2026","CORNER SHOP","Food: Groceries","Food","Groceries","",$12.50,$0.00,"Cleared"', [A, B]],
  'started and completed dates': ['Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-11-30 09:00:00,2026-12-01 10:00:00,CORNER SHOP,-12.50,0.00,USD,COMPLETED,987.50\nTOPUP,Current,2026-12-02 09:00:00,2026-12-02 10:00:00,PAYROLL,1500.00,0.00,USD,COMPLETED,2487.50', [A, B]],
  'day first, semicolons and decimal commas': ['Buchungsdatum;Verwendungszweck;Betrag;Saldo\n31.12.2025;OLD;-1,00;1.000,00\n01.12.2026;CORNER SHOP;-12,50;987,50\n02.12.2026;PAYROLL;1.500,00;2.487,50', [['2025-12-31', 'OLD', -100], A, B]],
  'pounds and day first': ['Date,Type,Description,Paid out,Paid in,Balance\n30/11/2026,DEB,OLD,\u00a31.00,,\u00a31000.00\n01/12/2026,DEB,CORNER SHOP,\u00a312.50,,\u00a3987.50\n02/12/2026,FPI,PAYROLL,,"\u00a31,500.00","\u00a32,487.50"', [['2026-11-30', 'OLD', -100], A, B]],
  'amount first, headers nobody uses': ['Sum,When,What\n-12.50,12/01/2026,CORNER SHOP\n1500.00,12/02/2026,PAYROLL', [A, B]],
  'letters after the amount': ['Date,Details,Amount,Balance\n1 Dec 2026,CORNER SHOP,12.50 DR,987.50 CR\n2 Dec 2026,PAYROLL,"1,500.00 CR","2,487.50 CR"', [A, B]],
  'amounts with a currency code': ['Booking date,Counterparty,Amount\n2026-12-01,CORNER SHOP,USD -12.50\n2026-12-02,PAYROLL,"USD 1,500.00"', [A, B]],
  'dates with a month name': ['Date,Description,Amount\n"Tue, Dec 1, 2026",CORNER SHOP,-12.50\n"Wed, Dec 2, 2026",PAYROLL,1500.00', [A, B]],
  'dates with no year': ['Date,Description,Amount\n12/01,CORNER SHOP,-12.50\n12/02,PAYROLL,1500.00\n12/30,LAST YEAR,-1.00', [['2025-12-30', 'LAST YEAR', -100], A, B]],
  'a true minus sign': ['Date,Description,Amount\n12/01/2026,CORNER SHOP,\u221212.50\n12/02/2026,PAYROLL,1500.00', [A, B]],
  'pipes, with a total at the end': ['Date|Description|Amount\n12/01/2026|CORNER SHOP|-12.50\n12/02/2026|PAYROLL|1500.00\n|Total|1487.50', [A, B]]
};
for (const [name, [src, want, owed]] of Object.entries(LAYOUTS)) await t(name, () => eq(brief(read(src, owed)), want));

await t('a file holding several accounts comes apart', () => {
  const r = I.readBankText('Date,Description,Amount,Account\n12/01/2026,A,-1.00,Checking\n12/01/2026,B,-2.00,Card\n12/02/2026,C,-3.00,Checking').table; eq(I.byAccount(r).map(x => [x.name, x.table.rows.length]), [['Checking', 2], ['Card', 1]]);
  eq(I.byAccount(I.readBankText('Date,Description,Amount,Account\n12/01/2026,A,-1.00,Checking').table).length, 1);
});
done('layouts');
