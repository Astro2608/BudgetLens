// Decorative landscape on the cover. The charts inside the report always use the user's numbers.
export function Landscape() {
  return <svg className="fh-land" viewBox="0 0 620 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id="fhSky" x2="0" y2="1">
        <stop stopColor="#305b7e"/><stop offset=".47" stopColor="#91c6c5"/><stop offset=".76" stopColor="#ffcd95"/>
      </linearGradient>
      <linearGradient id="fhLake" x2="0" y2="1">
        <stop stopColor="#ffe1a9"/><stop offset="1" stopColor="#54979d"/>
      </linearGradient>
      <linearGradient id="fhHill" x2=".8" y2="1">
        <stop stopColor="#316773"/><stop offset="1" stopColor="#102e46"/>
      </linearGradient>
      <path id="fhFir" d="M0 0l-5 14 3-1-6 12 4-1-7 15 10-2v6h2v-6l10 2-7-15 4 1-6-12 3 1z"/>
    </defs>
    <rect width="620" height="480" fill="url(#fhSky)"/>
    <g fill="none" stroke="#ffedc7" opacity=".35">{[91,121,152,185].map(r=><circle key={r} cx="370" cy="186" r={r}/>)}</g>
    <circle cx="370" cy="186" r="64" fill="#ffdf9a"/>
    <path fill="#f9eacb" opacity=".72" d="M18 129h212q-12-6-45-7-18-20-42-7-37-31-66 6zM375 94h152l-35-7q-22-18-41-4-24-7-40 7zM248 185h99l-30-5q-17-11-40 1z"/>
    <path fill="#639398" d="M0 292l109-107 37 20 56-34 101 78 52-36 38 20 92-94 19 17 48-62 68 45v215H0z"/>
    <path fill="#c3dad0" d="M400 226l85-87 19 17 48-62 51 34-48-18-7 26-14-6-30 50-17-19-42 51 10-25zM157 199l45-28 78 60-73-39 4 14-13-15z"/>
    <path fill="#3d7682" d="M0 180l50-12 138 91 48-20 118 50 166-76 12 1 88-36v174H0z"/>
    <path fill="url(#fhLake)" d="M0 289h620v191H0z"/>
    <path fill="#fff3c9" opacity=".75" d="M310 292h118l-60 4 49 4-99 2 72 6-31 6 24 3-69 12 12-11-19-5 39-10-28-5z"/>
    <path fill="#255665" d="M0 232l181 44 114 20-117 6 42 14L0 380zM620 218l-67 40-148 38 69 8-83 21 229 45z"/>
    <path fill="url(#fhHill)" d="M0 244q168 36 264 99t356 51v86H0z"/>
    <path fill="#133c4a" d="M620 275q-100 73-246 98T0 458v22h620z"/>
    {Array.from({length:40},(_,i)=>{
      const x=i<20?i*11:435+(i-20)*10;
      const y=i<20?260+i*4:352-(i-20)*3;
      const scale=(.55+Math.sin(i*4)*.22)*(i<20?1.6:1.2);
      return <use key={i} href="#fhFir" fill={i<20?'#244f60':'#143d4a'} transform={`translate(${x} ${y-36*scale}) scale(${scale})`}/>;
    })}
    <path fill="#d4a477" d="M130 480q24-34 162-58t54-43q-32-14 34-24l89-13-71 14q-60 11-26 20c113 38-139 58-162 104z"/>
    <path d="M176 480Q180 453 320 422T362 378Q317 364 469 342" stroke="#ffe4ac" fill="none" strokeWidth="3" strokeDasharray="5 7"/>
    {[[255,439],[383,395],[469,342]].map(([x,y])=><g key={x}><circle cx={x} cy={y} r="10" fill="#ffe4ac"/><circle cx={x} cy={y} r="5" fill="#17384e"/></g>)}
    <path d="M469 339v-51" stroke="#ffefd0" strokeWidth="3"/><path fill="#ff9663" d="M470 288l35 10-35 11z"/>
    <g fill="#0b2938">{[0,23,54,564,604].map((x,i)=><use key={x} href="#fhFir" transform={`translate(${x} ${[300,348,390,366,284][i]}) scale(${[5,4,3,4,6][i]})`}/>)}</g>
  </svg>;
}
