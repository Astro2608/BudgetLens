import { useId } from 'react';
// A decorative landscape. The flight path reacts to the selected scenario.
export function Horizon({ pace }: { pace: number }) {
  const id = useId();
  const y = [42, 74, 109][pace];
  return <svg className="horizon" aria-hidden="true" viewBox="0 0 720 330" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id={id+"sky"} x2="0" y2="1">
        <stop stopColor="#5045ac"/><stop offset=".35" stopColor="#a39bf4"/>
        <stop offset=".62" stopColor="#f4b0bb"/><stop offset=".8" stopColor="#ffce97"/>
      </linearGradient>
      <radialGradient id={id+"glow"}>
        <stop stopColor="#ffe0ab"/><stop offset="1" stopColor="#ffad83" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+"mist"} x2="1" y2=".15">
        <stop stopColor="#352c78"/><stop offset=".32" stopColor="#403588" stopOpacity=".94"/>
        <stop offset=".77" stopColor="#4c3696" stopOpacity="0"/>
      </linearGradient>
      <path id={id+"fir"} d="M0 0L-4 14 -2 13 -8 25 -4 23 -11 37 -5 34 -14 49 -2 46 -2 53 2 53 2 46 14 49 6 35 10 37 4 23 7 25 2 13 4 14Z"/>
    </defs>
    <path fill={"url(#"+id+"sky)"} d="M0 0H720V330H0Z"/>
    <circle cx="544" cy="194" r="174" fill={"url(#"+id+"glow)"}/>
    <circle cx="544" cy="194" r="49" fill="#fff0c7"/>
    {Array.from({length:40},(_,i)=><circle key={i} fill="white" cx={275+i*137%440} cy={10+i*47%116} r={i%5===0?1.4:.7} opacity=".65"/>)}
    <path fill="#ffdfdd" opacity=".52" d="M410 156q33-3 49-6l40 1 42 5ZM570 126l70-7 28 3 50 4ZM480 176l115-3 33 3Z"/>
    <path fill="#ad86cb" d="M0 235L357 171 393 183 414 176 486 211 512 204 562 218 635 170 672 182 720 150V330H0Z"/>
    <path fill="#7765bc" d="M0 187L280 139 349 196 398 175 439 212 461 208 541 243 594 211 611 213 674 170 720 198V330H0Z"/>
    <path fill="#534299" d="M0 235L277 172 350 206 379 205 496 256 556 249 598 227 640 223 720 181V330H0Z"/>
    <path fill="#392f78" d="M0 243Q281 175 426 254T720 230V330H0Z"/>
    <path fill="#201e51" d="M0 300Q285 223 434 297T720 233V330H0Z"/>
    {Array.from({length:56},(_,i)=>{
      const x=440+i*5.2, height=(i*29%47+16)*(i/54)**2;
      return <use key={i} href={"#"+id+"fir"} fill="#201e51" transform={`translate(${x} ${330-94*(i/54)**3-height}) scale(${height/50})`}/>;
    })}
    <path fill={"url(#"+id+"mist)"} d="M0 0H720V330H0Z"/>
    <path key={pace} className="flight-line" d={`M298 157 Q383 176 447 125 T614 ${y+9}`} stroke="white" strokeWidth="1.7" strokeDasharray="5 7" opacity=".8" fill="none"/>
    <g style={{transform:`translate(620px,${y}px) rotate(${pace*12-14}deg)`}}>
      <path fill="white" d="M-18 -5L28 -16 1 19 -2 5Z"/>
      <path fill="#bfc1ff" d="M-2 5L28 -16 5 7 1 19Z"/>
    </g>
  </svg>;
}
