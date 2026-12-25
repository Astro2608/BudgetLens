import { round, type Report } from './engine.ts';
import type { Topic } from './prices.ts';

export function priceExample(match:Report['prices']['comparisons'][number], currency:string) {
  const estimate = round(match.before * (1 + match.cost / 100),currency);
  return {estimate,difference:round(match.after-estimate,currency)};
}

// Compare against the last month, not a forecast of income or a claim that
// cutting spending makes the entire difference available to save.
export function testLimit(report:Report, index:number, percentage:number) {
  const item = report.choices?.[index];
  if (!item || report.available===null || report.missing || report.history.length<2 ||
      !Number.isFinite(percentage) || percentage<=0 || percentage>100) return null;
  const cut = round(item.last * percentage / 100,report.currency);
  const limit = round(item.last-cut,report.currency);
  const last = report.history[report.history.length-1];
  const after = round(report.plannedIncome-last.needs-last.loans-last.choices-last.savings+cut,report.currency);
  return {limit,cut,after};
}

export const priceTips:Record<Topic,string> = {
  Groceries:'Compare the price per kilo or litre on your next shop. A larger pack only helps if you use it all.',
  Dining:'Count meals out in each month. Compare the cost per meal before deciding how often to eat out.',
  Rent:'Check the rent in your lease and the next renewal date. Leave deposits out of your usual monthly rent.',
  Electricity:'Compare the units used and the rate per unit on both bills. Check how many days each bill covers.',
  Water:'Compare the number of days and the amount of water used on each bill.',
  Transit:'Count the trips on your travel statement. A top up may cover travel in more than one month.',
  Petrol:'Compare litres bought and price per litre. A longer commute can change your bill even when prices fall.',
  Taxi:'Count rides and check peak time fees. Pick one regular trip and compare the cost by bus or train.',
  Flights:'Check return fares for the same route, including bags. Put the total in your trip budget once.',
  Health:'Separate regular prescriptions from one time visits. Ask the clinic for an estimate before your next visit.',
  Education:'Check the next fee date. Divide the amount still due by the number of paydays before then.',
  Clothing:'Check which purchases were replacements. List what you still need before setting a limit.',
  Internet:'Check when your current rate ends. Compare the full cost of a new plan, including setup fees.',
  Mobile:'Check how much data you used. Compare plans that cover that amount, including any extra fees.',
  Transport:'Separate regular travel from occasional trips before setting a monthly travel budget.',
  Utilities:'Compare the units used, the rate and how many days each bill covers.'
};

type Resource = [name:string, url:string, use:string];
const worksheet:Resource = ['Consumer.gov budget worksheet','https://consumer.gov/your-money/budget-worksheet','Use this US worksheet as a template. Write in your own currency.'];
const planning:Record<string,Resource[]> = {
  SG:[
    ['MoneySense','https://www.moneysense.gov.sg/three-ways-to-shape-up-in-budgeting/','Make a budget from regular pay and bills. Check which costs you may have missed.'],
    ['Monetary Authority of Singapore','https://eservices.mas.gov.sg/rr','Look up a financial adviser by name or representative number. Confirm their identity with the firm.']
  ],
  US:[['Consumer Financial Protection Bureau','https://www.consumerfinance.gov/consumer-tools/educator-tools/your-money-your-goals/toolkit/','Use the bill calendar and savings plan to map out your next paydays.']],
  AU:[['Moneysmart','https://moneysmart.gov.au/budgeting/budget-planner','Make a plan that includes weekly, monthly and yearly costs.']],
  GB:[['MoneyHelper','https://www.moneyhelper.org.uk/en/everyday-money/budgeting/budget-planner','Compare your bills with your income and make a monthly plan.']],
  CA:[['Financial Consumer Agency of Canada','https://www.canada.ca/en/financial-consumer-agency/services/make-budget.html','Follow the steps to make a budget and check it against your spending.']],
  IN:[['SEBI Investor','https://investor.sebi.gov.in/moneymatters-budandfinangoal.html','Break a savings goal into monthly amounts and track your progress.']]
};
const counselling:Record<string,Resource> = {
  SG:['Credit Counselling Singapore','https://ccs.org.sg/consumer/counselling/','If credit card bills or unsecured loans are hard to pay, a counsellor can help you review repayment options.'],
  US:['Choosing a credit counsellor','https://www.consumerfinance.gov/ask-cfpb/what-is-credit-counseling-en-1451/','See what to ask a credit counsellor about services and fees.'],
  AU:['Moneysmart hardship support','https://moneysmart.gov.au/managing-debt/financial-hardship','Find a financial counsellor and steps for talking with your lender.'],
  GB:['MoneyHelper debt advice','https://www.moneyhelper.org.uk/en/money-troubles/dealing-with-debt/debt-advice-locator','Find free advice online, by phone or in person.'],
  CA:['Credit counselling in Canada','https://www.canada.ca/en/financial-consumer-agency/services/debt/debt-help.html','Check services and fees before choosing a credit counsellor.']
};

export function helpFor(r:Report) {
  const {country,goal} = r.profile;
  const local = planning[country] ?? [worksheet];
  const debt = counselling[country];
  const prioritiseDebt = goal==='Pay down loans' || (r.average.loans>0 && r.plannedIncome<r.base);
  return {resources:!debt ? local : prioritiseDebt ? [debt,...local] : [...local,debt], prioritiseDebt};
}
