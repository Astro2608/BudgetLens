import { useState } from 'react';
import { formatCurrency } from '../config/currencyConfig';
import { free, net, round, type Report } from './engine';

const names = ['Emergency fund','Steady pay','After loans','Spending','Room to spend','Saving habit'];
const point = (i:number,r:number) => [200+Math.sin(i*Math.PI/3)*r,170-Math.cos(i*Math.PI/3)*r];
const ring = (r:number) => names.map((_,i)=>point(i,r).join(',')).join(' ');
const labels = [[50,6],[85,23],[85,77],[50,94],[15,77],[15,23]];
function shape(values: Report['axes'], previous=false) {
  const points = values.map((v,i)=>point(i,118*(v??0)).join(','));
  if (values.every(v=>v!==null)) return <polygon className={previous?'past':'current'} points={points.join(' ')}/>;
  return values.map((v,i)=>v!==null && values[(i+1)%6]!==null &&
    <polyline key={i} className={previous?'past':'current'} points={points[i]+' '+points[(i+1)%6]} fill="none"/>);
}

export function Radar({report:r,previous}:{report:Report;previous?:Report}) {
  const [axis,select] = useState(0);
  const [compare,setCompare] = useState(false);
  const money = (n:number) => formatCurrency(n,r.currency);
  const incomes = r.history.map(m=>m.income);
  const n = r.history.length;
  const months = (count:number) => count+' of '+n+' months';
  const lowest = Math.min(...incomes);
  const highest = Math.max(...incomes);
  const data = [
    [r.base ? (r.reserve/r.base).toFixed(1)+' months' : '', 'Your emergency savings cover',
      money(r.reserve)+' set aside. Basic costs and loans averaged '+money(r.base)+' a month.',
      'Your goal is '+r.profile.months+(r.profile.months===1?' month':' months')+', or '+money(r.target)+'. '+(r.gap?money(r.gap)+' still to save.':'You reached your goal.')],
    [money(lowest),'Income in your lowest month',
      'Your highest month brought in '+money(highest)+'.','The closer these amounts are, the steadier your income was.'],
    [money(r.average.loans),'Average monthly loan payments',
      'You earned '+money(r.average.income)+' a month on average.','This point shows the share of income left after loan payments. Other bills still need to come out.'],
    [months(r.history.filter(h=>round(net(h),r.currency)>=0).length),'You covered your spending in',
      'We compared income with bills, loan payments and other purchases each month.','Moving money into savings does not count as spending.'],
    [money(r.available ?? 0),'Estimated room in a typical month',
      'We allowed for your usual spending and savings first.','This point shows how much of your average income is left, limited to cash you have not set aside.'],
    [months(r.history.filter(h=>h.savings>0 && round(free(h),r.currency)>=0).length),'You saved within your income in',
      'We count a month when you recorded savings and earned enough to cover them after spending.','Mark money you put aside as savings to track this habit.']
  ];
  const [value,title,line,detail] = data[axis];
  function previousValue(p:Report) {
    if (p.axes[axis]===null) return 'No estimate';
    const priorMonths = p.history.length;
    return [
      (p.reserve/p.base).toFixed(1)+' months',
      money(Math.min(...p.history.map(h=>h.income))),
      money(p.average.loans),
      Math.round((p.axes[3]??0)*priorMonths)+' of '+priorMonths+' months',
      money(p.available??0),
      Math.round((p.axes[5]??0)*priorMonths)+' of '+priorMonths+' months'
    ][axis];
  }
  const unavailable = [
    'Check that each month includes basic costs and that you included any loan payments.',
    'Include at least two months of records and some income to compare pay.',
    'Check that your income and any loan payments are recorded.',
    'Include at least two months with entries to compare spending.',
    'Use at least two months with entries, income, basic costs and any loan payments.',
    'Include at least two months with entries to compare saving habits.'
  ];
  return <section className="fh-radar">
    <div className="fh-chart">
      <div className="fh-radar-plot">
        <svg viewBox="0 0 400 340" aria-hidden="true">
          <defs><radialGradient id="fhGlow"><stop stopColor="#66f0ce" stopOpacity=".12"/><stop offset="1" stopColor="#66f0ce" stopOpacity=".45"/></radialGradient></defs>
          {[1,2,3,4].map(n=><polygon key={n} points={ring(29.5*n)} fill="none" stroke="#abc8dd" strokeOpacity=".28"/>)}
          {names.map((name,i)=><line key={name} x1="200" y1="170" x2={point(i,118)[0]} y2={point(i,118)[1]} stroke={axis===i?'#ffce91':'#7598ad'} strokeDasharray="3 5"/>)}
          {compare && previous && shape(previous.axes,true)}
          {shape(r.axes)}
          {r.axes.map((v,i)=>v!==null && <circle key={i} cx={point(i,v*118)[0]} cy={point(i,v*118)[1]} r="4" fill="#9df4da" stroke="#142f46" strokeWidth="2"/>)}
          {r.axes[axis]!=null && <circle cx={point(axis,r.axes[axis]*118)[0]} cy={point(axis,r.axes[axis]*118)[1]} r="7" fill="#ffd096" stroke="#142f46" strokeWidth="2"/>}
          {names.map((name,i)=><text key={name} x={point(i,148)[0]} y={point(i,148)[1]} textAnchor="middle"
            dominantBaseline="central" fill={i===axis?'#ffd096':'#eaf7ff'}>{i+1}</text>)}
        </svg>
        {names.map((name,i)=><button key={name} aria-pressed={i===axis} style={{left:labels[i][0]+'%',top:labels[i][1]+'%'}}
          onClick={()=>select(i)}><span aria-hidden="true">{i+1}. </span>{name}{r.axes[i]===null && <small>No estimate</small>}</button>)}
      </div>
      <p>Choose a label to see the numbers. Points nearer the edge show stronger results.</p>
      {previous && <label className="fh-check"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>
        Show saved report from {new Date(previous.created).toLocaleDateString('en-GB')} as a dotted line</label>}
    </div>
    <div className="fh-finding" aria-live="polite">
      <div className="fh-kicker">{names[axis]}</div>
      {r.axes[axis]===null ? <><h2>More detail needed</h2><p>{unavailable[axis]}</p></> :
        <><p>{title}</p><strong>{value}</strong><p>{line}</p><p>{detail}</p></>}
      {axis===0 && r.axes[0]!==null && <div className="fh-months" aria-label={r.profile.months+' month target'}>
        {Array.from({length:r.profile.months},(_,i)=><i key={i}><b style={{height:Math.max(0,Math.min(1,r.reserve/r.base-i))*100+'%'}}/></i>)}
      </div>}
      {compare && previous && <p>Previous report · {previousValue(previous)}</p>}
    </div>
  </section>;
}
