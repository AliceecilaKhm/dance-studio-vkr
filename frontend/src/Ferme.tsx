import { useEffect, useRef } from 'react'

// Подготовка, толчок, раскрытие ног, приземление и закрытие позиции.
const beats = '0;.16;.26;.46;.57;.73;.82;1'
function rotation(values: number[]) {
  return <animateTransform attributeName="transform" type="rotate" values={values.join(';')}
    keyTimes={beats} dur="4.4s" repeatCount="indefinite" calcMode="spline"
    keySplines={Array(7).fill('.4 0 .45 1').join(';')}/>
}
function Limb({arm=false, upper, lower, color}: {
  arm?: boolean; upper: number[]; lower: number[]; color: string
}) {
  const length = arm ? 28 : 43
  const width = arm ? 4 : 7
  return <g fill={color}>{rotation(upper.map(a=>-a))}
    <path d={`M${-width} 0 Q${-width-1} 12 -3 ${length} Q0 ${length+5} 3 ${length} Q${width} 16 ${width} 0 Q0 -7 ${-width} 0`}/>
    <g transform={`translate(0 ${length})`}><g>{rotation(lower.map((a,i)=>upper[i]-a))}
      <path d={`M-3 -2 Q${arm?-4:-6} 9 -2 ${length-2} L-1 ${length+7} Q1 ${length+11} 3 ${length+5} L2 ${length-2} Q6 8 3 -2Z`}/>
    </g></g>
  </g>
}
function Dancer() {
  return <>
    <ellipse cx="0" cy="99" rx="76" ry="3" fill="currentColor" opacity=".12"/>
    <g><animateTransform attributeName="transform" type="translate" dur="4.4s" repeatCount="indefinite"
      keyTimes={beats} values="0 0;0 10;0 -3;0 -22;0 -22;0 2;0 10;0 0"/>
      <Limb upper={[-5,-27,-12,-52,-52,-12,-28,-5]} lower={[5,30,-8,-54,-54,17,32,5]} color="var(--tights-back)"/>
      <Limb upper={[6,29,19,118,115,58,27,6]} lower={[-6,-28,24,122,119,62,-29,-6]} color="var(--tights)"/>
      <g transform="translate(-5 -39)"><Limb arm upper={[-26,-40,-100,-166,-166,-110,-56,-26]} lower={[-38,-52,-125,-173,-170,-124,-64,-38]} color="var(--skin)"/></g>
      <path d="M-8 -44 Q-12 -35 -7 -23 Q-4 -16 -12 -3 Q-10 5 0 7 Q15 5 9 -8 Q4 -19 11 -32 Q14 -41 5 -45Z" fill="var(--costume)"/>
      <path d="M-7 -14 Q-11 -3 -20 6 Q0 13 19 6 Q10 -4 7 -14Z" fill="var(--tights)"/>
      <g transform="translate(6 -39)"><Limb arm upper={[28,40,66,96,95,78,48,28]} lower={[38,52,79,106,103,90,56,38]} color="var(--skin)"/></g>
      <path d="M-3 -43 L-3 -53 L3 -54 L5 -44Z" fill="var(--skin)"/>
      <g transform="scale(-1 1)">
        <ellipse cx="0" cy="-58" rx="8" ry="11" fill="var(--skin)"/>
        <path d="M-8 -53 Q-15 -68 -3 -70 Q6 -73 9 -62 Q2 -60 -1 -64 Q-2 -55 -8 -53Z" fill="var(--hair)"/>
        <circle cx="-9" cy="-66" r="5.5" fill="var(--hair)"/>
      </g>
    </g>
  </>
}

export default function Ferme() {
  const svg = useRef<SVGSVGElement>(null)
  useEffect(()=>{
    const media=matchMedia('(prefers-reduced-motion: reduce)')
    const node=svg.current!
    function sync(){
      if(media.matches)node.pauseAnimations()
      else node.unpauseAnimations()
    }
    if(node.getCurrentTime()<.15)node.setCurrentTime(2.15)
    sync();media.addEventListener('change',sync)
    return ()=>media.removeEventListener('change',sync)
  },[])
  return <svg ref={svg} className="ferme" viewBox="-265 -128 530 232" aria-hidden="true">
    {[-170, 0, 170].map((x) => (
      <g key={x} className={x < 0 ? 'dancer dancer-sage' : x > 0 ? 'dancer dancer-blue' : 'dancer'} transform={`translate(${x} 0)`}>
        <Dancer />
      </g>
    ))}
  </svg>
}
