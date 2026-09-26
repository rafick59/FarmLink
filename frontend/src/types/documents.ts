export const DOCUMENT_TYPES = [
  "PRESCRIPTION",
  "LAB_RESULT",
  "CERTIFICATE",
  "REPORT",
  "HEALTH_BOOK",
  "PHOTO",
  "INVOICE",
  "OTHER",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export type FarmDocument = {
  id: string;
  farm_id: string;
  animal_id: string | null;
  number: string;
  doc_type: DocumentType;
  title: string;
  document_date: string;
  source: "UPLOAD" | "SCAN" | "GENERATED";
  mime_type: "application/pdf" | "image/jpeg" | "image/png";
  size_bytes: number;
  page_count: number | null;
  tags: string[];
  diagnosis_id: string | null;
  treatment_id: string | null;
  visit_id: string | null;
  uploaded_by: string | null;
  created_at: string;
  file_url: string;
  thumbnail_url: string | null;
};

export type DocumentUpload = {
  doc_type: DocumentType;
  title: string;
  document_date?: string;
  tags?: string;
};
