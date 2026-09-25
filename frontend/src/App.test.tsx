import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, test } from "vitest";

import App from "./App";
import i18n, { changeLanguage } from "./i18n";
import { AppThemeProvider } from "./theme/AppThemeProvider";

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
  act(() => changeLanguage("fr"));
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
