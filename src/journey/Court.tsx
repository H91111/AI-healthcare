// A single local SVG keeps the court sharp at both watch and desktop sizes.
export function Court() {
  return (
    <svg
      className="jt-art"
      viewBox="0 0 820 270"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="jsky" x2=".15" y2="1">
          <stop stopColor="#b8dacf" />
          <stop offset=".59" stopColor="#faf0c4" />
          <stop offset="1" stopColor="#ffcd90" />
        </linearGradient>
        <linearGradient id="jfade">
          <stop stopColor="#e2f0e5" />
          <stop offset=".34" stopColor="#e2f0e5" stopOpacity=".73" />
          <stop offset=".61" stopColor="#e2f0e5" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="jfloor" x2="1" y2=".6">
          <stop stopColor="#f7be76" />
          <stop offset="1" stopColor="#eb905c" />
        </linearGradient>
        <radialGradient id="jball" cx=".26" cy=".2" r=".82">
          <stop stopColor="#ffb443" />
          <stop offset=".6" stopColor="#f6772c" />
          <stop offset=".98" stopColor="#ae4426" />
        </radialGradient>
        <g id="jt-cypress">
          <path fill="#377866" d="M0 0q-16-2-3-55Q3-78 8-32T0 0" />
          <path fill="#215e53" d="M0 0V-50Q15-2 0 0" />
        </g>
        <g id="jt-tree">
          <path d="M-12-4q-29-6-12-28q-7-24 14-23q10-18 25-2q22-1 17 23q20 30-16 30z" fill="#5a9174" />
          <path d="M2 4V-45m0 29 13-12M3-23l-9-10" stroke="#376855" strokeWidth="3" />
        </g>
        <pattern id="jgrid" width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 0l10 10m0-10L0 10" fill="none" stroke="#3e7668" strokeWidth=".6" />
        </pattern>
        <pattern id="jwindows" width="13" height="10" patternUnits="userSpaceOnUse">
          <path fill="#8aab8b" d="M2 2h8v5H2z" />
        </pattern>
        <filter id="jpaper">
          <feTurbulence baseFrequency=".55" numOctaves="3" stitchTiles="stitch" />
        </filter>
      </defs>
      <path fill="url(#jsky)" d="M0 0h820v270H0z" />
      <circle cx="469" cy="107" r="59" fill="#fffae2" />
      <g fill="#fff9dd" opacity=".87">
        <path d="M186 85q24-9 53-8t45-16q25-21 61 4q27-3 35 9q55 0 64 11Z" />
        <path d="M520 49q20-5 42-5q9-16 29-11q23-24 53-1q21 0 28 10l49 7Z" />
        <path d="M397 32h81q-3-4-24-5q-12-10-25 1z" />
      </g>
      <path d="M123 181L362 106l39 11 53-17 45 11 51-25 73 35 53-28 144-36v142H150Z" fill="#b3c7a8" />
      <path d="M180 186l177-51 67 11 49-19 35 8 71-18 34 5 109-33 98 17v100H204Z" fill="#86af91" />
      <g fill="#fff0c3">
        <path d="M368 178v-44h56v-12h63v56zM552 180v-66h81v18h48v48z" />
        <path d="M426 123l29-14 29 14M546 115l47-16 47 16" fill="#de8560" />
        <path d="M369 137h116v37H369zM557 121h71v53h-71zM631 138h48v35h-48z" fill="url(#jwindows)" />
      </g>
      {[308, 325, 338, 391, 415, 492, 506, 542, 555, 614, 722, 763].map((x, i) => (
        <use
          key={x}
          href="#jt-cypress"
          transform={'translate(' + x + ' 181) scale(' + (1 + (i % 4) / 5) + ')'}
        />
      ))}
      {[280, 367, 454, 520, 597, 650, 734, 799].map((x, i) => (
        <use
          key={x}
          href="#jt-tree"
          transform={'translate(' + x + ' 188) scale(' + (0.66 + (i % 3) * 0.2) + ')'}
        />
      ))}
      <g stroke="#335e51" fill="none" strokeWidth="2">
        <path d="M368 65q7 0 11 6q2-8 11-9M399 47q5 0 9 5q3-7 9-6M517 69q6 0 10 4q0-6 10-7" />
      </g>
      <path fill="#498571" d="M204 194Q278 162 389 175Q541 156 651 177L820 154V210H196z" />
      <path d="M267 132H820V190H267Z" fill="url(#jgrid)" opacity=".55" />
      <path d="M216 131H820M216 169H820M216 187H820" stroke="#427769" strokeWidth="2" fill="none" />
      {[335, 409, 483, 557, 631, 705, 779].map((x) => (
        <path key={x} d={'M' + x + ' 125v64'} stroke="#366856" strokeWidth="3" />
      ))}
      <path fill="url(#jfloor)" d="M0 189h820v81H0z" />
      <path fill="#449885" d="M840 206H561C402 206 383 254 566 254H840Z" />
      <g fill="none" stroke="#fff2c1" strokeWidth="2.5">
        <path d="M0 198H820M812 206H561C402 206 383 254 566 254H820M560 206Q480 224 566 254M820 207L766 270M200 197l-87 73M438 199Q-40 230 467 278" />
      </g>
      <path d="M650 202l172 20v11l-186-28z" fill="#783e28" opacity=".29" />
      <path
        d="M706 201V84l-44-25M705 98L664 75"
        fill="none"
        stroke="#204e48"
        strokeWidth="8"
        strokeLinejoin="round"
      />
      <path d="M699 203v-84h15v84z" fill="#267067" />
      <path
        d="M620 28l64 9v60l-64-4z"
        fill="#fff7de"
        stroke="#25584f"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M630 39l44 6v42l-44-3z" fill="#d8e6d2" />
      <path d="M635 61l23 2v21l-23-1z" fill="none" stroke="#dd7648" strokeWidth="2.6" />
      <g stroke="#fff9dc" strokeWidth="1.6" fill="none">
        <path d="M607 84l7 24h21l7-24m-30 1 12 23 13-23m-17 0 12 23m-4-23-12 23m-7-14 30 1m-28 7 26 1" />
      </g>
      <ellipse cx="625" cy="84" rx="20" ry="3" stroke="#de572c" strokeWidth="3.5" fill="none" />
      <path fill="#246255" d="M746 0h74v164q-36-5-34-40q-35-6-20-40q-21-4-13-38q-30-14-7-46" />
      <path
        fill="#428968"
        d="M689 0h131v40q-28 19-36 6q-14 7-23-8q-18 15-32-4q-43 9-35-12q-32 3-5-22"
      />
      <path fill="#163f39" d="M811 190Q797 85 794 74L765 29l30 30L803 0h17v190Z" />
      <g transform="translate(596 230)">
        <ellipse cx="24" cy="25" rx="46" ry="6" fill="#713828" opacity=".34" />
        <circle r="27" fill="url(#jball)" />
        <g fill="none" stroke="#75351c" strokeWidth="2">
          <path d="M-26 5q28-15 48-20M-7-26Q-6-1 14 23M-25-10Q5-20 8-25M-17 21Q-8 1 26-1" />
        </g>
      </g>
      <g fill="#235d4c">
        <path d="M822 270H695q17-14 46-8q-21-22-42-23q25-9 57 11q-7-29-27-47q27 9 48 44q-4-32 3-52q10 10 12 50q12-39 30-47Z" />
      </g>
      <path
        fill="#75a368"
        d="M820 270h-89q26-10 40-6q-9-24-23-32q21 4 39 26q-3-32 31-53q-12 25-14 44l16-10Z"
      />
      <path d="M0 0h820v270H0z" fill="url(#jfade)" />
      <path d="M0 0h820v270H0z" filter="url(#jpaper)" opacity=".07" />
    </svg>
  )
}
