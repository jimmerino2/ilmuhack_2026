import { useId } from "react";

// MiaoMiao mascot: calico cat in a chef hat with 淼 on its forehead.
// useId keeps gradient/clip ids unique when several cats share a page.
export function Cat({ size = 46 }: { size?: number }) {
  const uid = useId().replace(/:/g, "");
  const gold = `mm-gold-${uid}`;
  const head = `mm-head-${uid}`;
  return (
    <svg
      viewBox="0 0 400 400"
      width={size}
      height={size}
      role="img"
      aria-label="MiaoMiao mascot"
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FBE08A" />
          <stop offset="0.5" stopColor="#E2AE2E" />
          <stop offset="1" stopColor="#B9821A" />
        </linearGradient>
        <clipPath id={head}>
          <ellipse cx="200" cy="222" rx="152" ry="124" />
        </clipPath>
      </defs>
      <g stroke="#2E2420" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" fill="#A39286">
        <path d="M68 176 L76 72 Q80 56 95 64 L170 114 Z" />
        <path d="M332 176 L324 72 Q320 56 305 64 L230 114 Z" />
      </g>
      <path d="M92 140 L97 92 L142 120 Z" fill="#F6B4B0" />
      <path d="M308 140 L303 92 L258 120 Z" fill="#F6B4B0" />
      <ellipse cx="200" cy="222" rx="152" ry="124" fill="#FFFDF8" />
      <g clipPath={`url(#${head})`}>
        <path
          d="M40 268 C66 232 100 204 142 194 C176 200 228 200 262 188 C292 176 322 158 362 160 L362 40 L40 40 Z"
          fill="#A39286"
        />
        <g fill="none" stroke="#6F5F55" strokeWidth="8" strokeLinecap="round">
          <path d="M58 214 Q74 206 90 212" />
          <path d="M54 236 Q68 228 82 234" />
          <path d="M344 170 Q330 164 316 170" />
        </g>
      </g>
      <ellipse cx="200" cy="222" rx="152" ry="124" fill="none" stroke="#2E2420" strokeWidth="7" />
      <text
        x="200"
        y="174"
        textAnchor="middle"
        fontFamily="'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif"
        fontWeight="900"
        fontSize="58"
        fill={`url(#${gold})`}
        stroke="#5A3F12"
        strokeWidth="2.5"
        paintOrder="stroke"
        strokeLinejoin="round"
      >
        淼
      </text>
      <g fill="none" stroke="#2E2420" strokeWidth="8" strokeLinecap="round">
        <path d="M126 236 Q149 210 172 236" />
        <path d="M228 236 Q251 210 274 236" />
      </g>
      <ellipse cx="116" cy="266" rx="24" ry="15" fill="#F6B4B0" />
      <ellipse cx="284" cy="266" rx="24" ry="15" fill="#F6B4B0" />
      <path
        d="M190 248 Q200 244 210 248 Q206 256 200 258 Q194 256 190 248 Z"
        fill="#E8828A"
        stroke="#2E2420"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M176 266 Q200 274 224 266 Q222 306 200 308 Q178 306 176 266 Z"
        fill="#E2585F"
        stroke="#2E2420"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path d="M184 292 Q200 280 216 292 Q212 305 200 306 Q188 305 184 292 Z" fill="#F6A3A3" />
      <path
        d="M168 258 Q184 274 200 260 Q216 274 232 258"
        fill="none"
        stroke="#2E2420"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g stroke="#2E2420" strokeWidth="4" strokeLinecap="round">
        <path d="M86 250 L28 238" />
        <path d="M84 266 L24 268" />
        <path d="M88 282 L32 298" />
        <path d="M314 250 L372 238" />
        <path d="M316 266 L376 268" />
        <path d="M312 282 L368 298" />
      </g>
      <g fill="#FFFDF8" stroke="#2E2420" strokeWidth="7" strokeLinejoin="round">
        <ellipse cx="124" cy="352" rx="42" ry="32" />
        <ellipse cx="276" cy="352" rx="42" ry="32" />
      </g>
      <g stroke="#2E2420" strokeWidth="5" strokeLinecap="round">
        <path d="M110 366 L110 382" />
        <path d="M138 366 L138 382" />
        <path d="M262 366 L262 382" />
        <path d="M290 366 L290 382" />
      </g>
      <g fill="#FFFFFF" stroke="#2E2420" strokeWidth="7" strokeLinejoin="round">
        <circle cx="166" cy="58" r="28" />
        <circle cx="234" cy="58" r="28" />
        <circle cx="200" cy="42" r="34" />
        <rect x="152" y="70" width="96" height="34" rx="10" />
      </g>
      <path d="M172 90 L228 90" stroke="#E6DCCF" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

export function CatTile({ size = 46 }: { size?: number }) {
  return (
    <div className="mm-logo-tile">
      <Cat size={size} />
    </div>
  );
}
