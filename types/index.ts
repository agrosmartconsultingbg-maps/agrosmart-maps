export type UserRole = "admin" | "client";

export type Profile = {
  id: string;
  full_name: string;
  role: UserRole;
  email: string | null;
};

export type Client = {
  id: string;
  name: string;
  village: string | null;
  user_id: string | null;
};

export type Field = {
  id: string;
  client_id: string;
  name: string;
  block_code: string | null;
  area_dka: number | null;
  photos: string[];
};

export type Treatment = {
  id: string;
  field_id: string;
  season: string;
  operation_type: string;
  product: string | null;
  norm: string | null;
  treatment_date: string;
  notes: string | null;
  photos: string[];
  created_by: string;
};

export type Visit = {
  id: string;
  field_id: string;
  visit_date: string;
  observation: string | null;
  recommendation: string | null;
  photos: string[];
};
