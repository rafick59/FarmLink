import { Box, type SxProps, type Theme } from "@mui/material";
import { useId } from "react";

import { brandColors } from "./brandColors";

type MarkTone = "light" | "dark";

const HEAD = "M32 13 C39 13 44 15.5 44.5 20 L43 36 C47 40 47.5 46 46 50 C44 55 39 57 32 57 C25 57 20 55 18 50 C16.5 46 17 40 21 36 L19.5 20 C20 15.5 25 13 32 13 Z";
const FACE_ABOVE_PULSE = "M0 0 H64 V38 H37.5 L35 34 L32 44 L28.5 31 L25.5 38 H0 Z";
const VIEWFINDER =
  "M2.5 12 V6.5 Q2.5 3.5 5.5 3.5 H11 M53 3.5 H58.5 Q61.5 3.5 61.5 6.5 V12 M2.5 52 V57.5 Q2.5 60.5 5.5 60.5 H11 M53 60.5 H58.5 Q61.5 60.5 61.5 57.5 V52";

/**
 * Symbole : tête de vache dont le museau est découpé par un pouls (le collier),
 * cadrée par un viseur (les caméras). `tone` = fond sur lequel il est posé.
 */
export function FarmPulseMark({ size = 48, tone = "light", viewfinder = true }: { size?: number; tone?: MarkTone; viewfinder?: boolean }) {
  const clipId = useId();
  const head = tone === "light" ? brandColors.deepGreen : brandColors.ivory;
  const eyes = tone === "light" ? brandColors.ivory : brandColors.night;
  const frame = tone === "light" ? brandColors.meadow : brandColors.meadowLight;

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden focusable="false">
      {viewfinder ? <path d={VIEWFINDER} stroke={frame} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" /> : null}
      <defs>
        <clipPath id={clipId}>
          <path d={HEAD} />
        </clipPath>
      </defs>
      <path d="M22 17 C17.5 16.5 14.5 13.5 13.5 8.5 C17 11 20 12 24 13.5 Z" fill={head} />
      <path d="M42 17 C46.5 16.5 49.5 13.5 50.5 8.5 C47 11 44 12 40 13.5 Z" fill={head} />
      <path d="M20.5 22 C15.5 19 10 19.5 6.5 23 C10 26.5 15.5 27 20.5 25 Z" fill={head} />
      <path d="M43.5 22 C48.5 19 54 19.5 57.5 23 C54 26.5 48.5 27 43.5 25 Z" fill={head} />
      <g clipPath={`url(#${clipId})`}>
        <rect x={0} y={0} width={64} height={64} fill={brandColors.amber} />
        <path d={FACE_ABOVE_PULSE} fill={head} />
      </g>
      <circle cx={26.5} cy={27} r={1.9} fill={eyes} />
      <circle cx={37.5} cy={27} r={1.9} fill={eyes} />
      <ellipse cx={27} cy={50} rx={2} ry={2.6} fill={tone === "light" ? brandColors.deepGreen : brandColors.night} />
      <ellipse cx={37} cy={50} rx={2} ry={2.6} fill={tone === "light" ? brandColors.deepGreen : brandColors.night} />
      {viewfinder ? (
        <>
          <path d="M8 38 H15.5" stroke={brandColors.amber} strokeWidth={3} strokeLinecap="round" />
          <path d="M48.5 38 H56" stroke={brandColors.amber} strokeWidth={3} strokeLinecap="round" />
        </>
      ) : null}
    </svg>
  );
}

/** Logo complet : symbole + « FarmPulse » en Bricolage Grotesque 800. */
export function FarmPulseLogo({
  size = 40,
  tone = "light",
  sx,
  component = "span",
}: {
  size?: number;
  tone?: MarkTone;
  sx?: SxProps<Theme>;
  component?: "span" | "h1";
}) {
  return (
    <Box component={component} aria-label={component === "h1" ? "FarmPulse" : undefined} sx={[{ display: "inline-flex", alignItems: "center", gap: size * 0.02, m: 0 }, ...(Array.isArray(sx) ? sx : [sx])]}>
      <FarmPulseMark size={size} tone={tone} />
      <Box
        component="span"
        dir="ltr"
        sx={{
          fontFamily: "'Bricolage Grotesque', system-ui, sans-serif",
          fontWeight: 800,
          fontSize: size * 0.62,
          letterSpacing: "-0.035em",
          lineHeight: 1,
          color: tone === "light" ? brandColors.deepGreen : brandColors.ivory,
          marginInlineStart: `${size * 0.18}px`,
        }}
      >
        Farm
        <Box component="span" sx={{ color: tone === "light" ? brandColors.meadow : brandColors.meadowLight }}>
          Pulse
        </Box>
      </Box>
    </Box>
  );
}
