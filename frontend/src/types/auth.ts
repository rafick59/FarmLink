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
  /** Address of the profile photo (under the API prefix); absent = the initials are shown. */
  avatar_url?: string | null;
};

/** A farm an account is attached to, with its role there. */
export type UserFarmLink = {
  farm_id: string;
  farm_name: string;
  role_name: string;
  active: boolean;
};

/** An account as the administrator's list returns it. */
export type ListedUser = User & { farms: UserFarmLink[] };

export type LoginPayload = {
  email: string;
  password: string;
};

export type LoginResult = {
  tokens: TokenPair;
  user: User;
};
