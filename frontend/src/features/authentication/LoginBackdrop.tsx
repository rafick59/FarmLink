import { keyframes } from "@emotion/react";
import { Box } from "@mui/material";
import { alpha } from "@mui/material/styles";

// The picture behind the login page. To use another one (Midjourney, DALL·E, Leonardo,
// Ideogram…): replace this file, wide format (16:9 or wider), sun in the upper right.
import loginBackdrop from "../../assets/farmpulse-login-pasture.png";
import { brandColors } from "../../components/brand/brandColors";

/** Where the sun is on the picture (percent of width, height): the glow follows it. */
const SUN = { x: 88, y: 14 };

// A slow drone flight: forward and sideways, then back.
const droneFlight = keyframes`
  from { transform: scale(1) translate3d(0, 0, 0); }
  to   { transform: scale(1.1) translate3d(-2%, -1.5%, 0); }
`;
// The evening sun breathing softly.
const sunBreath = keyframes`
  from { opacity: 0.55; transform: scale(1); }
  to   { opacity: 1;    transform: scale(1.08); }
`;
// Light haze crossing the sky; the pattern repeats twice, so the loop has no seam.
const hazeDrift = keyframes`
  from { transform: translate3d(0, 0, 0); }
  to   { transform: translate3d(-50%, 0, 0); }
`;

const stillWhenAsked = { "@media (prefers-reduced-motion: reduce)": { animation: "none" } };

/** The animated pasture behind the login page, under the green shade that keeps the text readable. */
export function LoginBackdrop() {
  return (
    // zIndex -1 inside the page's own stacking context (isolation): always behind its content.
    <Box aria-hidden sx={{ position: "fixed", inset: 0, zIndex: -1, overflow: "hidden", bgcolor: "farm.sidebar", pointerEvents: "none" }}>
      <Box
        sx={{
          position: "absolute",
          inset: "-4%",
          backgroundImage: `url(${loginBackdrop})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          willChange: "transform",
          animation: `${droneFlight} 40s ease-in-out infinite alternate`,
          ...stillWhenAsked,
        }}
      />
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          backgroundImage: `radial-gradient(circle at ${SUN.x}% ${SUN.y}%, ${alpha(brandColors.amber, 0.5)} 0%, ${alpha(brandColors.amber, 0.18)} 18%, transparent 38%)`,
          transformOrigin: `${SUN.x}% ${SUN.y}%`,
          mixBlendMode: "screen",
          animation: `${sunBreath} 7s ease-in-out infinite alternate`,
          ...stillWhenAsked,
        }}
      />
      <Box
        sx={(theme) => {
          const white = theme.palette.common.white;
          return {
            position: "absolute",
            top: 0,
            left: 0,
            width: "200%",
            height: "45%",
            backgroundImage: [
              `radial-gradient(ellipse 18% 30% at 15% 35%, ${alpha(white, 0.22)}, transparent 70%)`,
              `radial-gradient(ellipse 24% 22% at 45% 20%, ${alpha(white, 0.16)}, transparent 70%)`,
              `radial-gradient(ellipse 16% 26% at 78% 45%, ${alpha(white, 0.2)}, transparent 70%)`,
            ].join(", "),
            backgroundSize: "50% 100%",
            backgroundRepeat: "repeat-x",
            filter: "blur(6px)",
            mixBlendMode: "screen",
            maskImage: "linear-gradient(to bottom, black 40%, transparent)",
            animation: `${hazeDrift} 120s linear infinite`,
            ...stillWhenAsked,
          };
        }}
      />
      <Box
        sx={(theme) => ({
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(${theme.direction === "rtl" ? "270deg" : "90deg"}, ${alpha(theme.palette.farm.sidebar, 0.96)} 0%, ${alpha(theme.palette.farm.sidebar, 0.88)} 55%, ${alpha(theme.palette.farm.sidebar, 0.6)} 100%)`,
        })}
      />
    </Box>
  );
}
