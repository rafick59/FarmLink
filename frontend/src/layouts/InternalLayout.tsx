import DashboardIcon from "@mui/icons-material/Dashboard";
import AccountCircleOutlinedIcon from "@mui/icons-material/AccountCircleOutlined";
import CalendarMonthOutlinedIcon from "@mui/icons-material/CalendarMonthOutlined";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import LogoutIcon from "@mui/icons-material/Logout";
import MapIcon from "@mui/icons-material/Map";
import MenuIcon from "@mui/icons-material/Menu";
import AssignmentIcon from "@mui/icons-material/Assignment";
import SensorsIcon from "@mui/icons-material/Sensors";
import PeopleIcon from "@mui/icons-material/People";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import {
  AppBar,
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useState, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import { ColorModeSwitcher } from "../components/ColorModeSwitcher";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { brandColors } from "../components/brand/brandColors";
import { FarmPulseMark } from "../components/brand/FarmPulseLogo";
import { canVisit, isAdministrator, isVeterinarianOnly, seesActs } from "../features/authentication/access";
import { NotificationBell } from "../features/notifications/NotificationBell";
import { GlobalSearch } from "../features/search/GlobalSearch";
import { forgetPushSubscription } from "../features/notifications/phoneNotifications";
import { usesTasks } from "../features/tasks/taskHelpers";
import { useAuthStore } from "../store/authStore";

const drawerWidth = 264;

export function InternalLayout({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const clearSession = useAuthStore((state) => state.clearSession);
  // A shared phone stops receiving the notifications of the person leaving.
  const signOut = () => {
    void forgetPushSubscription().finally(clearSession);
  };
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const canManageUsers = isAdministrator(user) || Boolean(
    user?.roles.some((role) => role.name === "FARM_MANAGER" || role.name === "FARM_OWNER"),
  );
  const fullNavigation = [
    { label: t("nav.dashboard"), path: "/dashboard", icon: <DashboardIcon /> },
    { label: t("nav.farms"), path: "/farms", icon: <MapIcon /> },
    { label: t("nav.records"), path: "/records", icon: <AssignmentIcon /> },
    { label: t("nav.infrastructure"), path: "/infrastructure", icon: <SensorsIcon /> },
    { label: t("nav.alerts"), path: "/alerts", icon: <WarningAmberIcon /> },
    ...(seesActs(user) ? [{ label: t("nav.acts"), path: "/acts", icon: <MedicalServicesOutlinedIcon /> }] : []),
    { label: t("nav.calendar"), path: "/calendar", icon: <CalendarMonthOutlinedIcon /> },
    ...(usesTasks(user) ? [{ label: t("nav.tasks"), path: "/tasks", icon: <ChecklistOutlinedIcon /> }] : []),
    ...(canManageUsers ? [
      { label: t("nav.users"), path: "/users", icon: <PeopleIcon /> },
    ] : []),
  ];
  // A veterinarian only sees what concerns the animals: the herd and the alerts.
  const navigation = isVeterinarianOnly(user)
    ? fullNavigation.filter((item) => canVisit(user, item.path))
    : fullNavigation;
  const activeItem = location.pathname.startsWith("/profile")
    ? { label: t("nav.profile") }
    : navigation.find((item) => location.pathname.startsWith(item.path)) ??
      // An animal's page belongs to the register.
      (location.pathname.startsWith("/animals") ? navigation.find((item) => item.path === "/records") : undefined) ??
      navigation[0];
  const navigationContent = (afterNavigate?: () => void) => (
    <>
      <Toolbar sx={{ gap: 1.5 }}>
        <FarmPulseMark size={40} tone="dark" />
        <Box>
          <Typography variant="h6" sx={{ fontFamily: "'Bricolage Grotesque', system-ui, sans-serif", fontWeight: 800, letterSpacing: "-0.02em" }} dir="ltr">
            Farm<Box component="span" sx={{ color: brandColors.meadowLight }}>Pulse</Box>
          </Typography>
          <Typography variant="caption" sx={(theme) => ({ color: alpha(theme.palette.common.white, 0.72) })}>
            {user?.full_name ?? t("nav.internalAccess")}
          </Typography>
        </Box>
      </Toolbar>
      <Divider sx={(theme) => ({ borderColor: alpha(theme.palette.common.white, 0.16) })} />
      <List>
        {navigation.map((item) => (
          <ListItemButton
            key={item.path}
            selected={"path" in activeItem && item.path === activeItem.path}
            onClick={() => {
              navigate(item.path);
              afterNavigate?.();
            }}
          >
            <ListItemIcon sx={{ color: "inherit", minWidth: 40 }}>{item.icon}</ListItemIcon>
            <ListItemText primary={item.label} />
          </ListItemButton>
        ))}
      </List>
    </>
  );

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${drawerWidth}px)` },
          ml: { md: `${drawerWidth}px` },
          borderBottom: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          color: "text.primary",
        }}
      >
        <Toolbar sx={{ justifyContent: "space-between", px: { xs: 1, sm: 2 }, gap: 1 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
            <IconButton
              aria-label={t("nav.openNavigation")}
              color="inherit"
              onClick={() => setMobileNavigationOpen(true)}
              sx={{ display: { xs: "inline-flex", md: "none" } }}
            >
              <MenuIcon />
            </IconButton>
            {/* On a phone the page's own heading names it; the bar keeps room for its buttons. */}
            <Typography variant="h6" component="p" noWrap sx={{ display: { xs: "none", sm: "block" } }}>
              {activeItem.label}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0, sm: 1 }, flexShrink: 0 }}>
            <LanguageSwitcher />
            <ColorModeSwitcher />
            <GlobalSearch />
            <NotificationBell />
            <IconButton
              aria-label={t("nav.profile")}
              color={location.pathname.startsWith("/profile") ? "primary" : "inherit"}
              onClick={() => navigate("/profile")}
              sx={{ width: 44, height: 44 }}
            >
              <AccountCircleOutlinedIcon />
            </IconButton>
            <Button
              variant="text"
              startIcon={<LogoutIcon sx={(theme) => ({ transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined })} />}
              color="inherit"
              onClick={signOut}
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
              {t("nav.signOut")}
            </Button>
            <IconButton
              aria-label={t("nav.signOut")}
              color="inherit"
              onClick={signOut}
              sx={{ display: { xs: "inline-flex", sm: "none" } }}
            >
              <LogoutIcon sx={(theme) => ({ transform: theme.direction === "rtl" ? "scaleX(-1)" : undefined })} />
            </IconButton>
          </Box>
        </Toolbar>
      </AppBar>

      <Drawer
        variant="permanent"
        sx={(theme) => ({
          display: { xs: "none", md: "block" },
          width: drawerWidth,
          flexShrink: 0,
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            backgroundColor: theme.palette.farm.sidebar,
            backgroundImage: `linear-gradient(165deg, ${theme.palette.farm.sidebar}, ${theme.palette.primary.dark})`,
            color: theme.palette.common.white,
            borderRight: 0,
            "& .MuiListItemButton-root": {
              mx: 1,
              mb: 0.5,
              borderRadius: 2,
              color: alpha(theme.palette.common.white, 0.88),
              "&.Mui-selected, &.Mui-selected:hover": {
                backgroundColor: alpha(theme.palette.common.white, 0.17),
                color: theme.palette.common.white,
              },
              "&:hover": { backgroundColor: alpha(theme.palette.common.white, 0.1) },
            },
          },
        })}
      >
        {navigationContent()}
      </Drawer>

      <Drawer
        variant="temporary"
        open={mobileNavigationOpen}
        onClose={() => setMobileNavigationOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={(theme) => ({
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            backgroundColor: theme.palette.farm.sidebar,
            backgroundImage: `linear-gradient(165deg, ${theme.palette.farm.sidebar}, ${theme.palette.primary.dark})`,
            color: theme.palette.common.white,
            borderRight: 0,
            "& .MuiListItemButton-root": {
              mx: 1,
              mb: 0.5,
              borderRadius: 2,
              color: alpha(theme.palette.common.white, 0.88),
              "&.Mui-selected, &.Mui-selected:hover": {
                backgroundColor: alpha(theme.palette.common.white, 0.17),
                color: theme.palette.common.white,
              },
              "&:hover": { backgroundColor: alpha(theme.palette.common.white, 0.1) },
            },
          },
        })}
      >
        {navigationContent(() => setMobileNavigationOpen(false))}
      </Drawer>

      <Box component="main" sx={{ flexGrow: 1, width: { md: `calc(100% - ${drawerWidth}px)` } }}>
        <Toolbar />
        {children}
      </Box>
    </Box>
  );
}
