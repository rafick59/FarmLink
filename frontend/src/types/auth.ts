export type TokenPair = {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
};

export type Role = {
  id: string;
  name: string;
  description?: string | null;
};

export type User = {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  is_active: boolean;
  is_superuser: boolean;
  roles: Role[];
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type LoginResult = {
  tokens: TokenPair;
  user: User;
};
