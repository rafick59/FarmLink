import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test } from "vitest";

import App from "./App";
import i18n, { changeLanguage } from "./i18n";
import { AppThemeProvider } from "./theme/AppThemeProvider";
import { useColorModeStore } from "./theme/colorMode";

function renderApp() {
  const queryClient = new QueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <AppThemeProvider>
        <MemoryRouter initialEntries={["/"]}>
          <App />
        </MemoryRouter>
      </AppThemeProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  act(() => {
    changeLanguage("fr");
    useColorModeStore.getState().setMode("light");
  });
});

test("renders login in French as the first unauthenticated screen", () => {
  renderApp();

  expect(i18n.language).toBe("fr");
  expect(screen.getByRole("heading", { name: "FarmPulse" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Connexion" })).toBeInTheDocument();
  expect(document.documentElement.dir).toBe("ltr");
});

test("switches the login screen to Arabic and right-to-left", () => {
  renderApp();

  act(() => changeLanguage("ar"));

  expect(screen.getByRole("heading", { name: "تسجيل الدخول" })).toBeInTheDocument();
  expect(document.documentElement.dir).toBe("rtl");
  expect(document.documentElement.lang).toBe("ar");
});

test("cycles the appearance button through light, dark and system", async () => {
  renderApp();
  expect(document.documentElement.style.colorScheme).toBe("light");

  await userEvent.click(screen.getByRole("button", { name: "Apparence : Clair" }));

  expect(useColorModeStore.getState().mode).toBe("dark");
  expect(document.documentElement.style.colorScheme).toBe("dark");
  expect(window.localStorage.getItem("farmpulse.colorMode")).toBe("dark");

  await userEvent.click(screen.getByRole("button", { name: "Apparence : Sombre" }));

  expect(useColorModeStore.getState().mode).toBe("system");

  await userEvent.click(
    screen.getByRole("button", { name: "Apparence : Automatique (selon l'appareil)" }),
  );

  expect(useColorModeStore.getState().mode).toBe("light");
});
