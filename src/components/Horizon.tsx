import { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

const sunset = {
  skyTop: '#5045ac', skyMid: '#a39bf4', skyLow: '#f4b0bb', skyEdge: '#ffce97', glow: '#ffe0ab', glowEdge: '#ffad83', sun: '#fff0c7', clouds: '#ffdfdd', ridgeFar: '#ad86cb', ridgeHigh: '#7765bc', ridgeNear: '#534299', hill: '#392f78', trees: '#201e51', mist: '#352c78', mistMid: '#403588', mistEdge: '#4c3696', trail: 'white', planeFold: '#bfc1ff'
};

const sunrise = {
  skyTop: '#65b9c6', skyMid: '#97d2cb', skyLow: '#d9e8bd', skyEdge: '#ffd99c', glow: '#fff3bc', glowEdge: '#ffe0a0', sun: '#fff3c3', clouds: '#fff7df', ridgeFar: '#efc491', ridgeHigh: '#e2ab71', ridgeNear: '#ce965e', hill: '#bd814d', trees: '#906b45', mist: '#e0f2e8', mistMid: '#d7eee8', mistEdge: '#d7eee8', trail: '#215f6d', planeFold: '#9fcfca'
};
// A decorative landscape. The flight path reacts to the selected scenario.
export function Horizon({ pace }: { pace: number }) {
  const id = useId();
  const { isDark } = useTheme();
  const colors = isDark ? sunset : sunrise;
  const sunHeight = isDark ? 194 : 173;
  const y = [42, 74, 109][pace];
  return <svg className="horizon" aria-hidden="true" viewBox="0 0 720 330" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id={id+"sky"} x2="0" y2="1">
        <stop stopColor={colors.skyTop}/><stop offset=".35" stopColor={colors.skyMid}/>
        <stop offset=".62" stopColor={colors.skyLow}/><stop offset=".8" stopColor={colors.skyEdge}/>
      </linearGradient>
      <radialGradient id={id+"glow"}>
        <stop stopColor={colors.glow}/><stop offset="1" stopColor={colors.glowEdge} stopOpacity="0"/>
      </radialGradient>
      <linearGradient id={id+"mist"} x2="1" y2=".15">
        <stop stopColor={colors.mist}/><stop offset=".32" stopColor={colors.mistMid} stopOpacity=".94"/>
        <stop offset=".77" stopColor={colors.mistEdge} stopOpacity="0"/>
      </linearGradient>
      <path id={id+"fir"} d="M0 0L-4 14 -2 13 -8 25 -4 23 -11 37 -5 34 -14 49 -2 46 -2 53 2 53 2 46 14 49 6 35 10 37 4 23 7 25 2 13 4 14Z"/>
    </defs>
    <path fill={"url(#"+id+"sky)"} d="M0 0H720V330H0Z"/>
    <circle cx="544" cy={sunHeight} r="174" fill={"url(#"+id+"glow)"}/>
    <circle cx="544" cy={sunHeight} r={isDark ? 49 : 39} fill={colors.sun}/>
    {isDark && Array.from({length:40},(_,i)=><circle key={i} fill="white" cx={275+i*137%440} cy={10+i*47%116} r={i%5===0?1.4:.7} opacity=".65"/>)}
    {!isDark && <path fill={colors.clouds} opacity=".76"
      d="M302 110q24-6 44-5 12-9 37-9 16 0 32 7 30-3 57 7ZM574 59q24-6 39-4 23-12 47-3 22-2 43 7ZM384 143q34-7 61-5 30-8 59 5Z"/>}
    <path fill={colors.clouds} opacity=".52" d="M410 156q33-3 49-6l40 1 42 5ZM570 126l70-7 28 3 50 4ZM480 176l115-3 33 3Z"/>
    <path fill={colors.ridgeFar} d="M0 235L357 171 393 183 414 176 486 211 512 204 562 218 635 170 672 182 720 150V330H0Z"/>
    <path fill={colors.ridgeHigh} d="M0 187L280 139 349 196 398 175 439 212 461 208 541 243 594 211 611 213 674 170 720 198V330H0Z"/>
    {!isDark && <path fill="#fff0d5" opacity=".83" d="M357 171l36 12 21-7 23 11-23-4-12 9-9-4-13 5-23-22ZM635 170l37 12 48-32-29 32-19 8-14-8-23 8Z"/>}
    <path fill={colors.ridgeNear} d="M0 235L277 172 350 206 379 205 496 256 556 249 598 227 640 223 720 181V330H0Z"/>
    <path fill={colors.hill} d="M0 243Q281 175 426 254T720 230V330H0Z"/>
    <path fill={colors.trees} d="M0 300Q285 223 434 297T720 233V330H0Z"/>
    {Array.from({length:56},(_,i)=>{
      const x=440+i*5.2, height=(i*29%47+16)*(i/54)**2;
      return <use key={i} href={"#"+id+"fir"} fill={colors.trees} transform={`translate(${x} ${330-94*(i/54)**3-height}) scale(${height/50})`}/>;
    })}
    <path fill={"url(#"+id+"mist)"} d="M0 0H720V330H0Z"/>
    <path key={pace} className="flight-line" d={`M298 157 Q383 176 447 125 T614 ${y+9}`} stroke={colors.trail} strokeWidth="1.7" strokeDasharray="5 7" opacity=".8" fill="none"/>
    <g style={{transform:`translate(620px,${y}px) rotate(${pace*12-14}deg)`}}>
      <path fill="white" d="M-18 -5L28 -16 1 19 -2 5Z"/>
      <path fill={colors.planeFold} d="M-2 5L28 -16 5 7 1 19Z"/>
    </g>
  </svg>;
}
