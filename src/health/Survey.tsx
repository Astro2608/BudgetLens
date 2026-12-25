import { ArrowLeft, ArrowRight, Check, MapPin, BriefcaseBusiness, Users, Flag, ShieldCheck } from 'lucide-react';
import type { Profile } from './engine';

const regions = 'AE AR AT AU BD BE BR CA CH CL CN CO CZ DE DK EG ES FI FR GB HK HU ID IE IL IN IT JP KE KR LK MX MY NG NL NO NP NZ PH PK PL PT QA RO SA SE SG TH TR TW UA US VN ZA'.split(' ');
const names = new Intl.DisplayNames(['en'], {type:'region'});
export const regionName = (code:string) => names.of(code) ?? code;
const questions = [
  {key:'country', icon:MapPin, title:'Where do you live?', hint:'We use local prices to put your spending in context.', options:[]},
  {key:'income', icon:BriefcaseBusiness, title:'How do you earn money?', hint:'If your income varies, we plan around your lowest month.', options:['Regular pay','Self employed','Pay varies','Family support','No income now']},
  {key:'household', icon:Users, title:'Who relies on this money?', hint:'Include anyone whose bills you help pay.', options:['Just me','My partner and me','My family','Other people too']},
  {key:'goal', icon:Flag, title:'What matters most right now?', hint:'Your choice shapes the steps at the end of your report.', options:['Build emergency savings','Pay down loans','Save for a purchase','Make room for fun','Keep spending steady']},
  {key:'months', icon:ShieldCheck, title:'How long should your savings last?', hint:'Imagine your income stopped. Choose how many months of bills and basic costs you want covered.', options:['1','3','6','12']}
] as const;

interface Props {
  profile:Profile; step:number; update:(p:Profile)=>void; back:()=>void; next:()=>void;
}
export function Survey({profile,step,update,back,next}:Props) {
  const {key,icon:Icon,title,hint,options} = questions[step];
  return <section className="fh-sheet fh-survey">
    <div className="fh-track"><span style={{width:(step+1)*20+'%'}}/></div>
    <div className="fh-kicker"><Icon size={19}/> Question {step+1} of 5</div>
    <h2>{title}</h2><p>{hint}</p>
    {key === 'country' ? <>
      <select aria-label="Country of residence" value={profile.country} onChange={e=>update({...profile,country:e.target.value})}>
        <option value="">Choose your country</option>
        {regions.sort((a,b)=>regionName(a).localeCompare(regionName(b))).map(c=><option key={c} value={c}>{regionName(c)}</option>)}
      </select>
      <p>{profile.country === 'SG' ? 'Singapore has monthly prices for specific purchases.' :
        'Singapore has monthly price details. Other listed countries have annual figures where available.'}</p>
    </> : <div className="fh-options">
      {options.map(option => <button type="button" key={option} aria-pressed={String(profile[key])===option}
        onClick={()=>update({...profile,[key]:key==='months'?Number(option):option})}>
        {key==='months' ? option + (option==='1'?' month':' months') : option}
        {String(profile[key])===option && <Check size={17}/>}</button>)}
    </div>}
    <div className="fh-actions"><button onClick={back}><ArrowLeft/>Back</button>
      <button className="fh-primary" disabled={!profile[key]} onClick={next}>{step===4?'Review accounts':'Next'}<ArrowRight/></button>
    </div>
  </section>;
}
