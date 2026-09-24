import DashboardIcon from "@mui/icons-material/Dashboard";
import LogoutIcon from "@mui/icons-material/Logout";
import MapIcon from "@mui/icons-material/Map";
import MenuIcon from "@mui/icons-material/Menu";
import PetsIcon from "@mui/icons-material/Pets";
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
import { useLocation, useNavigate } from "react-router-dom";

import { useAuthStore } from "../store/authStore";

const drawerWidth = 264;

export function InternalLayout({ children }: PropsWithChildren) {
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const clearSession = useAuthStore((state) => state.clearSession);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();
  const navigate = useNavigate();
  const isAdministrator = Boolean(
    user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"),
  );
  const canManageUsers = isAdministrator || Boolean(
    user?.roles.some((role) => role.name === "FARM_MANAGER" || role.name === "FARM_OWNER"),
  );
  const navigation = [
    { label: "Dashboard", path: "/dashboard", icon: <DashboardIcon /> },
    { label: "Farms", path: "/farms", icon: <MapIcon /> },
    { label: "Animals", path: "/animals", icon: <PetsIcon /> },
    { label: "Animal records", path: "/records", icon: <AssignmentIcon /> },
    { label: "Infrastructure", path: "/infrastructure", icon: <SensorsIcon /> },
    { label: "Alerts", path: "/alerts", icon: <WarningAmberIcon /> },
    ...(canManageUsers ? [
      { label: "User management", path: "/users", icon: <PeopleIcon /> },
    ] : []),
  ];
  const activeItem = navigation.find((item) => location.pathname.startsWith(item.path)) ?? navigation[0];
  const navigationContent = (afterNavigate?: () => void) => (
    <>
      <Toolbar sx={{ gap: 1.5 }}>
        <SensorsIcon />
        <Box>
          <Typography variant="h6">FarmPulse</Typography>
          <Typography variant="caption" sx={(theme) => ({ color: alpha(theme.palette.common.white, 0.72) })}>
            {user?.full_name ?? "Internal access"}
          </Typography>
        </Box>
      </Toolbar>
      <Divider sx={(theme) => ({ borderColor: alpha(theme.palette.common.white, 0.16) })} />
      <List>
        {navigation.map((item) => (
          <ListItemButton
            key={item.path}
            selected={location.pathname.startsWith(item.path)}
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
        <Toolbar sx={{ justifyContent: "space-between" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <IconButton
              aria-label="Open navigation"
              color="inherit"
              onClick={() => setMobileNavigationOpen(true)}
              sx={{ display: { xs: "inline-flex", md: "none" } }}
            >
              <MenuIcon />
            </IconButton>
            <Typography variant="h6" component="p">
              {activeItem.label}
            </Typography>
          </Box>
          <Button variant="text" startIcon={<LogoutIcon />} color="inherit" onClick={clearSession}>
            Sign out
          </Button>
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
