import React from "react";
import { C } from "./tokens";

// Same geometry as brand/logo/3lach-mark.svg (traced from the original PNG).
// `ring` 0..1 draws the ring, `ai` 0..1 reveals the letters (for the sting).
export const Mark: React.FC<{ size: number; ring?: number; ai?: number; id?: string }> = ({
  size,
  ring = 1,
  ai = 1,
  id = "m",
}) => {
  const circ = 2 * Math.PI * 395;
  return (
    <svg width={size} height={size} viewBox="0 0 1080 1080">
      <defs>
        <linearGradient id={`${id}g`} x1="120" y1="120" x2="960" y2="960" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={C.gradient[0]} />
          <stop offset="1" stopColor={C.gradient[1]} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x={344} y={432} width={366 * ai} height={234} />
        </clipPath>
      </defs>
      <circle cx="540" cy="540" r={370 + 2} fill={C.bg} />
      <circle
        cx="540"
        cy="540"
        r="395"
        fill="none"
        stroke={`url(#${id}g)`}
        strokeWidth="50"
        strokeDasharray={`${circ * ring} ${circ}`}
        transform="rotate(-135 540 540)"
      />
      <g clipPath={`url(#${id}c)`} fill={C.accent}>
        <path fillRule="evenodd" d="M344 666L430 432H517L603 666H523L513 633H431L421 666ZM447 580L472 497L497 580Z" />
        <rect x="635" y="432" width="75" height="234" />
      </g>
    </svg>
  );
};
