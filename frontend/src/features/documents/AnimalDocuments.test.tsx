import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import "../../i18n";
import { useAuthStore } from "../../store/authStore";
import { AppThemeProvider } from "../../theme/AppThemeProvider";
import type { FarmDocument } from "../../types/documents";
import { deleteDocument } from "../../api/documentsApi";
import { AnimalDocuments } from "./AnimalDocuments";

const documents: FarmDocument[] = [
  {
    id: "d1",
    farm_id: "f1",
    animal_id: "a1",
    number: "FP-2026-000012",
    doc_type: "PRESCRIPTION",
    title: "Ordonnance mammite",
    document_date: "2026-09-24",
    source: "GENERATED",
    mime_type: "application/pdf",
    size_bytes: 12000,
    page_count: 1,
    tags: [],
    diagnosis_id: null,
    treatment_id: null,
    visit_id: null,
    uploaded_by: "vet",
    created_at: "2026-09-24T08:00:00Z",
    file_url: "/api/v1/documents/d1/file",
    thumbnail_url: null,
  },
  {
    id: "d2",
    farm_id: "f1",
    animal_id: "a1",
    number: "FP-2026-000013",
    doc_type: "PHOTO",
    title: "Sabot postérieur droit",
    document_date: "2026-09-25",
    source: "UPLOAD",
    mime_type: "image/jpeg",
    size_bytes: 80000,
    page_count: null,
    tags: ["boiterie"],
    diagnosis_id: null,
    treatment_id: null,
    visit_id: null,
    uploaded_by: "someone-else",
    created_at: "2026-09-25T08:00:00Z",
    file_url: "/api/v1/documents/d2/file",
    thumbnail_url: null,
  },
];

vi.mock("../../api/documentsApi", () => ({
  getAnimalDocuments: vi.fn(async () => documents),
  fetchDocumentBlob: vi.fn(async () => new Blob()),
  generateAnimalPdf: vi.fn(),
  deleteDocument: vi.fn(),
  uploadAnimalDocument: vi.fn(),
  scanAnimalDocument: vi.fn(),
}));

function signIn(roles: string[]) {
  useAuthStore.setState({
    accessToken: "token",
    refreshToken: "refresh",
    user: {
      id: "vet",
      email: "vet@farm.tn",
      full_name: "Dr Test",
      is_active: true,
      is_superuser: false,
      roles: roles.map((name) => ({ id: name, name })),
    },
  });
}

function renderSection() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AppThemeProvider>
        <AnimalDocuments animalId="a1" />
      </AppThemeProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => signIn(["VETERINARIAN"]));
afterEach(() => useAuthStore.setState({ accessToken: null, refreshToken: null, user: null }));

test("a veterinarian sees the cow's documents, filters them and can add some", async () => {
  renderSection();

  expect(await screen.findByText("Ordonnance mammite")).toBeInTheDocument();
  expect(screen.getByText("Sabot postérieur droit")).toBeInTheDocument();
  expect(screen.getByText(/FP-2026-000012/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Ajouter un document/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Carnet sanitaire/ })).toBeInTheDocument();
  // Only the author (or the owner) may delete: here, the prescription only.
  expect(screen.getAllByRole("button", { name: "Supprimer" })).toHaveLength(1);

  // Deleting asks first, in the application's own dialog; « Annuler » keeps the document.
  await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
  const dialog = await screen.findByRole("dialog", { name: "Supprimer ce document ?" });
  expect(dialog).toHaveTextContent("Ordonnance mammite");
  expect(within(dialog).getByRole("button", { name: "Annuler" })).toHaveFocus();
  await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(deleteDocument).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Supprimer" }));
  const again = await screen.findByRole("dialog");
  await userEvent.click(within(again).getByRole("button", { name: "Supprimer" }));
  await waitFor(() => expect(deleteDocument).toHaveBeenCalledWith("d1", expect.anything()));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  await userEvent.click(screen.getByRole("button", { name: "Photo" }));
  await waitFor(() => expect(screen.queryByText("Ordonnance mammite")).not.toBeInTheDocument());
  expect(screen.getByText("Sabot postérieur droit")).toBeInTheDocument();
});

test("a read-only member consults the documents without adding any", async () => {
  signIn(["READ_ONLY"]);
  renderSection();

  expect(await screen.findByText("Ordonnance mammite")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Ajouter un document/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Scanner/ })).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /Ouvrir/ })).toHaveLength(2);
});
