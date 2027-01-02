/** The console's own words for the doors it walks (8.1, 8.6). */

/** The ladder on the staff roster: owner, editor, reporter, contributor, ad manager,
    and the two line editors the first desk kept. */
export type Role = 'owner' | 'superadmin' | 'editor' | 'reporter' | 'contributor' | 'admanager' | 'opinion' | 'news';

/** Every sentence the API is allowed to answer a write with, so the shell can tell a
    closed door apart from a wrong password without reading prose. */
export type GateCode =
  | 'sign_in_required'
  | 'staff_only'
  | 'staff_disabled'
  | 'two_factor_enrolment'
  | 'two_factor_required'
  | 'two_factor_locked'
  | 'password_change_required'
  | 'permission_required'
  | 'code_rejected'
  | 'session_expired'
  | 'locked'
  | 'code_required';

export interface Enrolment {
  secret: string;
  otpauth_url: string;
  issuer: string;
  account: string;
  digits: number;
  period: number;
}

export interface Session {
  user: { id: number; username: string; name: string; email: string };
  role: Role;
  permissions: string[];
  /** Same keys, labelled: the server only sends the ones this seat holds. */
  permission_keys?: PermissionEntry[];
  enrolled: boolean;
  recovery_left: number;
  admin_expires_at: number | null;
  last_admin_login_at?: string | null;
}

export interface SignInChallenge {
  detail: string;
  code: GateCode;
  username: string;
  totp?: Enrolment;
  recovery_left?: number;
  retry_in?: number;
}

export interface SignedIn extends Session {
  amr: string[];
  recovery_codes: string[] | null;
}

export interface Seat {
  username: string;
  name: string;
  email: string;
  role: Role;
  is_enabled: boolean;
  enrolled: boolean;
  granted_keys: string[];
  denied_keys: string[];
  permissions: string[];
  granted_by: string | null;
  granted_by_name?: string | null;
  granted_at: string;
  revoked_at: string | null;
  last_admin_login_at: string | null;
  recovery_left: number;
  codes_locked_until: string | null;
  /** True until the person has replaced the password the console wrote for them. */
  must_change_password: boolean;
}

export interface PermissionEntry {
  key: string;
  label: string;
  group: string;
  group_label?: string;
  roles: Role[];
}

export interface Catalogue {
  groups: { id: string; label: string }[];
  permissions: PermissionEntry[];
}

/** One row of the log of every staff action (8.10). `actor` is null when the platform
    wrote the row itself, and `by` is the same fact already put into words. */
export interface AuditLine {
  id: number;
  actor: string | null;
  by: string;
  action: string;
  family: string;
  target: string;
  detail: string;
  created_at: string;
}

/** A family of actions with its count. `contract` marks the families this desk promises
    to keep, so the screen can print their zeroes instead of leaving them out. */
export interface AuditFacet {
  id: string;
  label: string;
  n: number;
  contract: boolean;
}

export interface AuditTotals {
  entries: number;
  people: number;
  system: number;
  newest: string | null;
}

/** One keyset page of the log, with the facets the screen filters itself by. */
export interface AuditPage {
  results: AuditLine[];
  next_cursor: string | null;
  has_more: boolean;
  generated_at: string;
  facets: {
    families: AuditFacet[];
    actors: { actor: string; n: number }[];
    actions: { action: string; n: number }[];
  };
  summary: AuditTotals;
  whole: AuditTotals;
  filters: { actor: string; family: string; action: string; q: string; since: string; until: string };
  contract: string[];
}
