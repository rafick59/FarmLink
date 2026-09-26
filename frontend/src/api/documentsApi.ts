import { axiosClient } from "./axiosClient";
import type { DocumentType, DocumentUpload, FarmDocument } from "../types/documents";

export async function getAnimalDocuments(
  animalId: string,
  filters: { doc_type?: DocumentType; q?: string } = {},
): Promise<FarmDocument[]> {
  const { data } = await axiosClient.get<FarmDocument[]>(`/animals/${animalId}/documents`, {
    params: filters,
  });
  return data;
}

function uploadForm(details: DocumentUpload): FormData {
  const form = new FormData();
  form.append("doc_type", details.doc_type);
  form.append("title", details.title);
  if (details.document_date) form.append("document_date", details.document_date);
  if (details.tags) form.append("tags", details.tags);
  return form;
}

export async function uploadAnimalDocument(
  animalId: string,
  file: File,
  details: DocumentUpload,
): Promise<FarmDocument> {
  const form = uploadForm(details);
  form.append("file", file);
  const { data } = await axiosClient.post<FarmDocument>(`/animals/${animalId}/documents`, form);
  return data;
}

/** Phone photos, one per page, assembled into one PDF by the server. */
export async function scanAnimalDocument(
  animalId: string,
  photos: File[],
  details: DocumentUpload,
): Promise<FarmDocument> {
  const form = uploadForm(details);
  photos.forEach((photo) => form.append("photos", photo));
  const { data } = await axiosClient.post<FarmDocument>(`/animals/${animalId}/documents/scan`, form);
  return data;
}

export type GeneratedAnimalPdf = "record" | "health-book";

export async function generateAnimalPdf(
  animalId: string,
  kind: GeneratedAnimalPdf,
): Promise<FarmDocument> {
  const { data } = await axiosClient.post<FarmDocument>(`/animals/${animalId}/pdf/${kind}`);
  return data;
}

export async function deleteDocument(documentId: string): Promise<void> {
  await axiosClient.delete(`/documents/${documentId}`);
}

/**
 * Files are private to the farm: they are fetched with the session token,
 * then shown from a local blob address (never a public link).
 */
export async function fetchDocumentBlob(documentId: string, part: "file" | "thumbnail"): Promise<Blob> {
  const { data } = await axiosClient.get<Blob>(`/documents/${documentId}/${part}`, {
    responseType: "blob",
  });
  return data;
}
