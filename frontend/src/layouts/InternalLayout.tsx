import DashboardIcon from "@mui/icons-material/Dashboard";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import MapIcon from "@mui/icons-material/Map";
import MenuIcon from "@mui/icons-material/Menu";
import AssignmentIcon from "@mui/icons-material/Assignment";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import SensorsIcon from "@mui/icons-material/Sensors";
import PeopleIcon from "@mui/icons-material/People";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  AppBar,
  Box,
  ButtonBase,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { alpha, useTheme, type Theme } from "@mui/material/styles";
import { useState, type PropsWithChildren, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { ColorModeSwitcher } from "../components/ColorModeSwitcher";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { brandColors } from "../components/brand/brandColors";
import { FarmPulseMark } from "../components/brand/FarmPulseLogo";
import { UserAvatar } from "../components/UserAvatar";
import { canVisit, isAdministrator, isVeterinarianOnly, mainRole, seesActs, seesEvents, seesInfrastructure } from "../features/authentication/access";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { PassageToasts } from "../features/notifications/PassageToasts";
import { GlobalSearch } from "../features/search/GlobalSearch";
import { forgetPushSubscription } from "../features/notifications/phoneNotifications";
import { usesTasks } from "../features/tasks/taskHelpers";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

const drawerWidth = 264;
const railWidth = 76;
const collapsedKey = "farmpulse.sidebarCollapsed";

/** The sidebar's folded state is a per-viewer convenience: kept in this browser when it can be. */
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(collapsedKey) === "1";
  } catch {
    return false;
  }
}
function saveCollapsed(value: boolean) {
  try {
    localStorage.setItem(collapsedKey, value ? "1" : "0");
  } catch {
    // Private window or blocked storage: the sidebar simply opens unfolded next time.
  }
}

const sidebarPaper = (theme: Theme) => ({
  backgroundColor: theme.palette.farm.sidebar,
  backgroundImage: `linear-gradient(170deg, ${theme.palette.farm.sidebar} 0%, ${theme.palette.primary.dark} 100%)`,
  color: theme.palette.common.white,
  borderRight: 0,
  overflowX: "hidden" as const,
  // On the dark green sidebar, a light thumb (the page keeps the theme's colour).
  "&, & *": { scrollbarColor: `${alpha(theme.palette.common.white, 0.28)} transparent` },
  "& ::-webkit-scrollbar-thumb, &::-webkit-scrollbar-thumb": { backgroundColor: alpha(theme.palette.common.white, 0.28) },
  "& ::-webkit-scrollbar-thumb:hover, &::-webkit-scrollbar-thumb:hover": { backgroundColor: alpha(theme.palette.common.white, 0.5) },
  "& .MuiListItemButton-root": {
    minHeight: 48,
    mx: 1.25,
    mb: 0.5,
    borderRadius: 2.5,
    color: alpha(theme.palette.common.white, 0.82),
    transition: theme.transitions.create(["background-color", "color"], { duration: theme.transitions.duration.shorter }),
    "& .MuiListItemIcon-root": { color: "inherit" },
    "&.Mui-selected, &.Mui-selected:hover": {
      backgroundColor: alpha(theme.palette.common.white, 0.16),
      color: theme.palette.common.white,
    },
    "&:hover": { backgroundColor: alpha(theme.palette.common.white, 0.09), color: theme.palette.common.white },
  },
});

export function InternalLayout({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up("md"));
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null);
  const clearSession = useAuthStore((state) => state.clearSession);
  // A shared phone stops receiving the notifications of the person leaving.
  const signOut = () => {
    setAccountAnchor(null);
    void forgetPushSubscription().finally(clearSession);
  };
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const canManageUsers = isAdministrator(user) || Boolean(
    user?.roles.some((role) => role.name === "FARM_MANAGER" || role.name === "FARM_OWNER"),
  );
  const fullNavigation: Array<{ label: string; path: string; icon: ReactElement }> = [
    { label: t("nav.dashboard"), path: "/dashboard", icon: <DashboardIcon /> },
    { label: t("nav.farms"), path: "/farms", icon: <MapIcon /> },
    { label: t("nav.records"), path: "/records", icon: <AssignmentIcon /> },
    ...(seesInfrastructure(user) ? [{ label: t("nav.infrastructure"), path: "/infrastructure", icon: <SensorsIcon /> }] : []),
    { label: t("nav.alerts"), path: "/alerts", icon: <WarningAmberIcon /> },
    ...(seesActs(user) ? [{ label: t("nav.acts"), path: "/acts", icon: <MedicalServicesOutlinedIcon /> }] : []),
    { label: t("nav.calendar"), path: "/calendar", icon: <CalendarMonthOutlinedIcon /> },
    { label: t("nav.cameras"), path: "/cameras", icon: <VideocamOutlinedIcon /> },
    // Every line passage of a farm, with its frame (owner and administrator).
    ...(seesEvents(user) ? [{ label: t("nav.events"), path: "/evenements", icon: <EventNoteOutlinedIcon /> }] : []),
    ...(usesTasks(user) ? [{ label: t("nav.tasks"), path: "/tasks", icon: <ChecklistOutlinedIcon /> }] : []),
    ...(canManageUsers ? [
      { label: t("nav.users"), path: "/users", icon: <PeopleIcon /> },
    ] : []),
  ];
  // A veterinarian only sees what concerns the animals: the herd and the alerts.
  const navigation = isVeterinarianOnly(user)
    ? fullNavigation.filter((item) => canVisit(user, item.path))
    : fullNavigation;
  const onProfile = location.pathname.startsWith("/profile");
  const activeItem = onProfile
    ? { label: t("nav.profile"), icon: <AccountCircleOutlinedIcon /> }
    : navigation.find((item) => location.pathname.startsWith(item.path)) ?? navigation[0];
  // The role given to the account: administrator, owner, manager, veterinarian or worker.
  const role = mainRole(user);
  const roleLabel = role ? enumLabel("role", role) : t("nav.internalAccess");
  const toggleLabel = collapsed ? t("nav.expand") : t("nav.collapse");

  const toggleNavigation = () => {
    if (!desktop) {
      setMobileNavigationOpen(true);
      return;
    }
    setCollapsed((current) => {
      saveCollapsed(!current);
      return !current;
    });
    // Maps and charts follow the new width once the sidebar has finished moving.
    window.setTimeout(() => window.dispatchEvent(new Event("resize")), theme.transitions.duration.standard + 50);
  };

  // `rail`: only the icons are shown (the folded desktop sidebar), their names as tooltips.
  // `foldable`: the desktop sidebar, with its small fold button astride its edge.
  const navigationContent = (rail: boolean, afterNavigate?: () => void, foldable = false) => (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Box
        component="button"
        type="button"
        onClick={() => { navigate("/dashboard"); afterNavigate?.(); }}
        aria-label={t("nav.dashboard")}
        sx={{
          all: "unset",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1,
          px: 1,
          pt: rail ? 2 : 3,
          pb: rail ? 2 : 2.5,
          "&:focus-visible": { outline: `2px solid ${brandColors.meadowLight}`, outlineOffset: -4, borderRadius: 2 },
        }}
      >
        <Box sx={{ transition: theme.transitions.create("transform"), "&:hover": { transform: "scale(1.04)" } }}>
          <FarmPulseMark size={rail ? 44 : 76} tone="dark" />
        </Box>
        {rail ? null : (
          <Typography
            variant="h5"
            component="p"
            dir="ltr"
            sx={{ fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1, textAlign: "center" }}
          >
            Farm<Box component="span" sx={{ color: brandColors.meadowLight }}>Pulse</Box>
          </Typography>
        )}
      </Box>
      <Box sx={{ position: "relative" }}>
        <Divider sx={{ borderColor: alpha(theme.palette.common.white, 0.14), mx: 2 }} />
        {foldable ? (
          <Tooltip title={toggleLabel} placement={theme.direction === "rtl" ? "left" : "right"}>
            <IconButton
              aria-label={toggleLabel}
              aria-expanded={!collapsed}
              onClick={toggleNavigation}
              sx={{
                position: "absolute",
                top: "50%",
                right: -14,
                transform: "translateY(-50%)",
                zIndex: 1,
                width: 28,
                height: 28,
                p: 0,
                bgcolor: "background.paper",
                color: "text.primary",
                border: 1,
                borderColor: "divider",
                boxShadow: `0 1px 6px ${alpha(theme.palette.common.black, 0.25)}`,
                "&:hover": { bgcolor: "background.paper", color: "primary.main" },
                // A mouse target of 44 px around the small visible button.
                "&::before": { content: '""', position: "absolute", inset: -8 },
              }}
            >
              {/* Points to where the sidebar will go (mirrored in Arabic). */}
              {collapsed
                ? <ChevronRightIcon sx={{ fontSize: 20, transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined }} />
                : <ChevronLeftIcon sx={{ fontSize: 20, transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined }} />}
            </IconButton>
          </Tooltip>
        ) : null}
      </Box>
      <List component="nav" aria-label={t("nav.mainNavigation")} sx={{ flexGrow: 1, overflowY: "auto", overflowX: "hidden", py: 1.5 }}>
        {navigation.map((item) => {
          const button = (
            <ListItemButton
              key={item.path}
              selected={location.pathname.startsWith(item.path)}
              aria-label={rail ? item.label : undefined}
              onClick={() => {
                navigate(item.path);
                afterNavigate?.();
              }}
              // Unfolded: a bar marks the open page; folded, the highlighted square is enough.
              sx={rail ? { justifyContent: "center", px: 0 } : { "&.Mui-selected": { boxShadow: `inset 3px 0 0 ${brandColors.meadowLight}` } }}
            >
              <ListItemIcon sx={{ minWidth: rail ? 0 : 40, justifyContent: "center" }}>{item.icon}</ListItemIcon>
              {rail ? null : <ListItemText primary={item.label} primaryTypographyProps={{ fontWeight: 600, noWrap: true }} />}
            </ListItemButton>
          );
          return rail ? <Tooltip key={item.path} title={item.label} placement={theme.direction === "rtl" ? "left" : "right"} arrow>{button}</Tooltip> : button;
        })}
      </List>
    </Box>
  );

  const sideWidth = collapsed ? railWidth : drawerWidth;
  const widthTransition = theme.transitions.create(["width", "margin"], { duration: theme.transitions.duration.standard });

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${sideWidth}px)` },
          ml: { md: `${sideWidth}px` },
          transition: widthTransition,
          borderBottom: 1,
          borderColor: "divider",
          bgcolor: alpha(theme.palette.background.paper, 0.88),
          backdropFilter: "blur(10px)",
          color: "text.primary",
          boxShadow: `0 1px 12px ${alpha(theme.palette.common.black, theme.palette.mode === "dark" ? 0.4 : 0.06)}`,
        }}
      >
        <Toolbar sx={{ justifyContent: "space-between", px: { xs: 1, sm: 2 }, gap: 1, minHeight: { xs: 64 } }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, minWidth: 0 }}>
            {/* On a computer the sidebar folds with its own button; a phone opens it from here. */}
            {desktop ? null : (
              <IconButton
                aria-label={t("nav.openNavigation")}
                aria-expanded={mobileNavigationOpen}
                color="inherit"
                onClick={toggleNavigation}
                sx={{ width: 44, height: 44, border: 1, borderColor: "divider", borderRadius: 2.5 }}
              >
                <MenuIcon />
              </IconButton>
            )}
            {/* On a phone the page's own heading names it; the bar keeps room for its buttons. */}
            <Box sx={{ display: { xs: "none", sm: "flex" }, alignItems: "center", gap: 1, minWidth: 0, color: "primary.main" }}>
              {activeItem.icon}
              <Typography variant="h6" component="p" noWrap sx={{ color: "text.primary", fontWeight: 700 }}>
                {activeItem.label}
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0, sm: 0.75 }, flexShrink: 0 }}>
            <GlobalSearch />
            <LanguageSwitcher />
            <ColorModeSwitcher />
            <NotificationBell />
            <Tooltip title={t("nav.account")}>
              <ButtonBase
                aria-label={t("nav.account")}
                aria-haspopup="menu"
                aria-expanded={Boolean(accountAnchor)}
                onClick={(event) => setAccountAnchor(event.currentTarget)}
                sx={{
                  minWidth: 44,
                  minHeight: 44,
                  ml: { sm: 0.5 },
                  px: { xs: 0.5, md: 1 },
                  gap: 1.25,
                  borderRadius: 999,
                  "&:hover": { bgcolor: "action.hover" },
                  "&.Mui-focusVisible": { outline: 2, outlineColor: "primary.main", outlineStyle: "solid" },
                }}
              >
                <UserAvatar user={user} size={34} sx={{ bgcolor: onProfile ? "primary.main" : "primary.dark" }} />
                {/* Name and role beside the photo on a computer; on a phone, in the menu. */}
                <Box sx={{ display: { xs: "none", md: "block" }, textAlign: "start", minWidth: 0, maxWidth: 200 }}>
                  <Typography variant="body2" fontWeight={700} noWrap lineHeight={1.25}>
                    {user?.full_name ?? t("nav.internalAccess")}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap component="p" lineHeight={1.25}>
                    {roleLabel}
                  </Typography>
                </Box>
              </ButtonBase>
            </Tooltip>
            <Menu
              anchorEl={accountAnchor}
              open={Boolean(accountAnchor)}
              onClose={() => setAccountAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              slotProps={{ paper: { sx: { mt: 1, minWidth: 240, borderRadius: 3 } } }}
            >
              <Box sx={{ px: 2, py: 1.25 }}>
                <Typography fontWeight={700} noWrap>{user?.full_name ?? t("nav.internalAccess")}</Typography>
                <Typography variant="body2" color="text.secondary" noWrap>{roleLabel}</Typography>
              </Box>
              <Divider />
              <MenuItem onClick={() => { setAccountAnchor(null); navigate("/profile"); }} sx={{ minHeight: 48 }}>
                <ListItemIcon><AccountCircleOutlinedIcon fontSize="small" /></ListItemIcon>
                {t("nav.profile")}
              </MenuItem>
              <MenuItem onClick={signOut} sx={{ minHeight: 48, color: "error.main" }}>
                <ListItemIcon sx={{ color: "inherit" }}>
                  <LogoutIcon fontSize="small" sx={{ transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined }} />
                </ListItemIcon>
                {t("nav.signOut")}
              </MenuItem>
            </Menu>
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        sx={{
          display: { xs: "none", md: "block" },
          width: sideWidth,
          flexShrink: 0,
          transition: widthTransition,
          // Visible overflow: the fold button sits astride the sidebar's edge (the list scrolls itself).
          "& .MuiDrawer-paper": { ...sidebarPaper(theme), width: sideWidth, transition: widthTransition, overflow: "visible" },
        }}
      >
        {navigationContent(collapsed, undefined, true)}
      </Drawer>

      <Drawer
        variant="temporary"
        open={mobileNavigationOpen}
        onClose={() => setMobileNavigationOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": { ...sidebarPaper(theme), width: drawerWidth },
        }}
      >
        {navigationContent(false, () => setMobileNavigationOpen(false))}
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, minWidth: 0, width: { md: `calc(100% - ${sideWidth}px)` }, transition: widthTransition }}>
        <Toolbar sx={{ minHeight: { xs: 64 } }} />
        {children}
      </Box>
      <PassageToasts />
    </Box>
  );
}
