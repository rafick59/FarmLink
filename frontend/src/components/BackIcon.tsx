import ArrowBackIcon from "@mui/icons-material/ArrowBack";

/** Flèche « retour » qui pointe vers la droite en arabe (lecture de droite à gauche). */
export function BackIcon() {
  return <ArrowBackIcon sx={{ transform: (theme) => (theme.direction === "rtl" ? "scaleX(-1)" : undefined) }} />;
}
