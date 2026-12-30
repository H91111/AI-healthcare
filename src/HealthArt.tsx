import { memo } from 'react'
import './healthArt.css'

// All scenes are decorative. Keep them deterministic so journal updates do not
// reshuffle the artwork, and keep the subject in the central mobile crop.
const sequence = (n: number) => Array.from({ length: n }, (_, i) => i)

function Sun({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="currentColor">
      <circle r={r * 1.39} opacity=".42" strokeDasharray=".5 4.3" />
      <circle r={r * 1.11} opacity=".33" strokeWidth=".7" />
      <circle r={r} stroke="none" fill="currentColor" />
      {sequence(8).map((i) => {
        const y = r * (0.03 + i * 0.13)
        const left = -Math.sqrt(r * r - y * y)
        return (
          <path
            key={i}
            d={`M${left} ${y}h${r * (0.48 + i * 0.22)}`}
            stroke="#fff"
            strokeWidth={r * 0.026}
          />
        )
      })}
    </g>
  )
}

export const Landscape = memo(function Landscape() {
  return (
    <svg
      className="health-landscape"
      viewBox="0 0 760 300"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
    >
      <g opacity=".37" strokeWidth=".8">
        <circle cx="579" cy="97" r="114" />
        <path d="M164 212C288 108 487 143 689 23T880 9" strokeDasharray="2 6" />
        <path d="M372 0C476 65 584 43 719 87S857 209 903 229" />
        <path d="M318 97H765M579 0V234" strokeDasharray=".6 4" />
      </g>
      <Sun x={579} y={97} r={38} />
      <g stroke="none" fill="currentColor">
        <circle cx="465" cy="97" r="3.4" />
        <circle cx="659" cy="16" r="2.2" />
        <circle cx="719" cy="87" r="2.3" />
        <circle cx="392" cy="45" r="1.8" />
      </g>
      <g strokeWidth="1.3">
        <path d="M339 81q9 -2 12 6q2 -8 14 -10M371 57q5 0 7 4q1 -4 9 -6M402 73q4 -1 6 3q1 -3 7 -4" />
      </g>
      {/* Contours flow between successive ridgelines, opening up to the sky. */}
      {sequence(30).map((i) => (
        <path
          key={i}
          opacity={0.22 + i * 0.015}
          strokeWidth=".86"
          d={`M-8 ${133 + i * 7} C179 ${256 + i * 4} 298 ${62 + i * 3} 401 ${125 + i * 2.6} S552 ${202 + i * 5} 640 ${135 + i * 4} Q710 ${83 + i * 6} 780 ${113 + i * 7}`}
        />
      ))}
      <path d="M-5 257C184 210 271 310 417 227S593 248 778 143V312H-5Z" fill="#f7f7f7" />
      {sequence(26).map((i) => (
        <path
          key={i}
          opacity={0.88 - i * 0.018}
          strokeWidth=".92"
          d={`M-5 ${257 + i * 3}C184 ${210 + i * 3} 271 ${310 + i * 2} 417 ${227 + i * 5} S593 ${248 + i * 1.4} 778 ${143 + i * 7}`}
        />
      ))}
    </svg>
  )
})

function Walk() {
  return (
    <>
      <Sun x={206} y={39} r={16} />
      <path
        d="M-4 81Q53 56 121 75T243 69Q319 46 366 66M-5 89Q68 64 116 80T237 77Q320 55 366 73"
        opacity=".35"
      />
      <path d="M-5 86Q39 71 126 94T365 77M-5 101Q102 70 209 89T365 91M178 86C245 95 98 104 111 142M184 86C280 98 146 107 219 142" />
      {[
        [-52, 15, 0.85],
        [96, 19, 0.79],
        [36, 32, 0.63],
        [0, 0, 1],
      ].map(([x, y, s]) => (
        <g key={x} transform={`translate(${144 + x} ${y}) scale(${s})`}>
          <path d="M3 17C20 11 34 46 21 64C12 78 -12 77 -21 62C-29 48 -14 16 3 17Z" fill="#f8f8f8" />
          {sequence(7).map((i) => (
            <path key={i} d={`M-6 20Q${-42 + 6 * i} 55 -3 74`} opacity=".64" />
          ))}
          <path d="M0 99V35M0 55l11 -12M0 64l-12 -13M0 73l15 -14M0 99l-45 9" strokeWidth="1.45" />
        </g>
      ))}
    </>
  )
}

function Listen() {
  return (
    <>
      {sequence(9).map((i) => (
        <path
          key={i}
          opacity=".48"
          d={`M-6 68Q24 ${37 + i * 8} 57 68T118 68T179 68T240 68T301 68T366 68`}
        />
      ))}
      <circle cx="180" cy="68" r="52" fill="#222" />
      {sequence(11).map((i) => (
        <circle
          key={i}
          cx="180"
          cy="68"
          r={21 + i * 2.7}
          stroke="#eee"
          opacity=".58"
          strokeWidth=".65"
        />
      ))}
      <circle cx="180" cy="68" r="16" fill="#fafafa" />
      <circle cx="180" cy="68" r="3" fill="currentColor" />
      <path d="M239 30V67L212 93" stroke="white" strokeWidth="5" />
      <path d="M239 30V67L212 93" strokeWidth="2" />
      <path d="M222 84l-11 11" strokeWidth="5" />
      <circle cx="239" cy="30" r="6" fill="#f8f8f8" />
    </>
  )
}

function Sketch() {
  return (
    <>
      <circle cx="157" cy="62" r="47" fill="#dfdfdf" stroke="none" />
      <path
        strokeWidth="1.4"
        d="M-4 108C49 109 159 102 190 106S183 114 169 110Q144 105 143 58C144 70 222 68 217 57C213 48 152 47 143 57C157 50 202 49 217 58C227 70 208 106 195 106C212 99 210 88 228 87C252 84 244 55 225 65C215 71 224 74 227 69C231 64 244 76 231 81C205 88 226 96 207 104C188 112 119 88 108 104S260 113 252 103C245 97 203 108 228 108L364 108"
      />
      {sequence(7).map((i) => (
        <path key={i} d={`M${154 + i * 2.7} 72q2 22 12 26`} opacity=".6" />
      ))}
      <path d="M178 46C209 31 145 39 181 15C159 23 206 33 189 42M167 45C175 36 143 35 162 25" />
      <path d="M261 35l8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 3 -8Z" fill="currentColor" />
    </>
  )
}

function Photo() {
  return (
    <>
      <path
        d="M-6 80Q84 68 127 88M229 86Q312 50 366 59M-6 86Q63 75 126 93M232 93Q291 69 366 66"
        opacity=".43"
      />
      <path d="M104 35V24H115M245 24H256V35M104 99V110H115M245 110H256V99" />
      <g transform="rotate(-10 180 68)">
        <path d="M127 22H233V114H127Z" fill="#fff" />
        <path d="M135 30H225V93H135Z" fill="#eee" />
        <Sun x={194} y={49} r={9} />
        <path d="M135 75L160 47L185 72L206 54L225 77V93H135Z" fill="#bbb" />
        <path d="M135 86L173 63L202 84L225 68V93H135Z" fill="#222" />
        <path d="M135 103H164M207 103H225" />
      </g>
    </>
  )
}

function Sound() {
  return (
    <>
      {sequence(15).map((i) => (
        <ellipse key={i} cx="180" cy="82" rx={11 + 13 * i} ry={3 + i * 3} opacity={0.86 - i * 0.046} />
      ))}
      <path d="M180 82V21M224 66Q269 24 363 57M136 66Q91 24 -3 57" strokeDasharray="2 4" />
      <path d="M117 29q8 -2 11 4q1 -6 9 -7M213 38q6 -1 8 4q3 -6 9 -6" />
      <circle cx="180" cy="47" r="16" fill="#f7f7f7" />
      <circle cx="180" cy="47" r="11" strokeDasharray="1 3" />
      <circle cx="180" cy="47" r="4" fill="currentColor" />
      <circle cx="136" cy="66" r="3" fill="currentColor" />
      <circle cx="224" cy="66" r="3" fill="currentColor" />
    </>
  )
}

function Journal() {
  return (
    <>
      <circle cx="205" cy="62" r="45" fill="#ddd" stroke="none" />
      <path d="M-2 90C125 96 50 42 112 81S54 110 99 90S134 110 167 90" />
      <path
        d="M166 91C166 51 207 14 239 16Q234 33 219 47L229 42Q214 68 193 71L202 72Q190 89 166 91Z"
        fill="#fff"
      />
      <path d="M150 112Q188 57 239 16M166 91Q214 33 239 16Q197 50 166 91" strokeWidth="1.45" />
      {sequence(9).map((i) => (
        <path key={i} d={`M${174 + i * 5.4} ${80 - i * 6}l${5 + i * 0.45} ${-19 + i * 0.6}`} />
      ))}
      <path d="M172 84l25 -10M181 74l31 -14M187 67L218 53M196 57L218 47M208 44L230 32" />
      <path d="M101 112H368M196 96Q210 87 212 93T225 91T229 92T257 90T367 92" />
    </>
  )
}

const scenes: Record<string, () => React.JSX.Element> = {
  walk: Walk,
  listen: Listen,
  sketch: Sketch,
  photo: Photo,
  sound: Sound,
  journal: Journal,
}

export const Cover = memo(function Cover({ id }: { id: string }) {
  const Scene = scenes[id] ?? Walk
  return (
    <div className="cover health-art">
      <svg
        viewBox="0 0 360 136"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Scene />
      </svg>
    </div>
  )
})
