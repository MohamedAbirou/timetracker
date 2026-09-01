// ─── User & Auth ─────────────────────────────────────────────

export interface User {
  id: number;
  fullName: string;
  email: string;
  jobTitle: string;
  accessLevel?: string;
  avatarUrl?: string | null;
  platformRole?: string;
  gender?: string;
  nationality?: string;
  workLocation?: string;
  employmentType?: string;
}

export interface OrgMembership {
  id: string;
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: string;
}

export interface LoginResult {
  ok: boolean;
  user?: User;
  /** True when user has multiple orgs and must pick one before proceeding */
  orgsRequired?: boolean;
  organizations?: OrgMembership[];
  ipWarning?: boolean;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  isPaused?: boolean;
  pauseEvents?: PauseEvent[];
  totalPausedSeconds?: number;
  message?: string;
}

export interface SelectOrgResult {
  ok: boolean;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  isPaused?: boolean;
  pauseEvents?: PauseEvent[];
  totalPausedSeconds?: number;
  ipWarning?: boolean;
  message?: string;
}

// ─── Attendance ──────────────────────────────────────────────

export interface PauseEvent {
  pausedAt: string;
  resumedAt: string | null;
  durationSeconds?: number;
}

export interface AttendanceStatus {
  checkedIn: boolean;
  checkedOut: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  isPaused: boolean;
  pauseEvents: PauseEvent[];
  totalPausedSeconds: number;
}

export interface CheckinResult {
  ok: boolean;
  checkedIn?: boolean;
  checkInTime?: string;
  location?: string;
  isPaused?: boolean;
  message?: string;
}

export interface CheckoutResult {
  ok: boolean;
  checkedOut?: boolean;
  checkOutTime?: string;
  totalPausedSeconds?: number;
  wasAutoResumed?: boolean;
  message?: string;
}

export interface PauseResult {
  ok: boolean;
  paused?: boolean;
  pausedAt?: string;
  totalPauseEvents?: number;
  message?: string;
}

export interface ResumeResult {
  ok: boolean;
  resumed?: boolean;
  resumedAt?: string;
  totalPausedSeconds?: number;
  totalPauseEvents?: number;
  lastPauseDuration?: number;
  message?: string;
}

// ─── History ─────────────────────────────────────────────────

export interface HistoryRecord {
  date: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  isPaused: boolean;
  pauseEvents: PauseEvent[];
  totalPausedSeconds: number;
}

// ─── App State ───────────────────────────────────────────────

export interface AppState {
  user: User | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  isPaused: boolean;
  pauseEvents: PauseEvent[];
  totalPausedSeconds: number;
  ipWarning: boolean;
  screenshotPermission: boolean;
  syncPending: number;
}

// ─── API Response Wrapper ────────────────────────────────────

export interface ApiResponse<T = unknown> {
  ok: boolean;
  status?: number;
  data?: T;
  message?: string;
}

// ─── IPC Channel Map ─────────────────────────────────────────
// Defines the contract between main ↔ renderer

export interface IpcInvokeChannels {
  "auth:login": {
    args: { email: string; password: string };
    return: LoginResult;
  };
  "auth:logout": { args: void; return: { ok: boolean } };
  "auth:select-org": {
    args: { orgId: string };
    return: SelectOrgResult;
  };
  "attendance:checkin": { args: void; return: CheckinResult };
  "attendance:checkout": { args: void; return: CheckoutResult };
  "attendance:pause": { args: void; return: PauseResult };
  "attendance:resume": { args: void; return: ResumeResult };
  "attendance:fetch-status": {
    args: void;
    return: ApiResponse<AttendanceStatus>;
  };
  "attendance:fetch-date": {
    args: { date: string };
    return: ApiResponse<AttendanceStatus>;
  };
  "attendance:fetch-week": {
    args: { startDate: string; endDate: string };
    return: ApiResponse<HistoryRecord[]>;
  };
  "app:state": { args: void; return: AppState };
  "app:get-autostart": { args: void; return: boolean };
  "app:set-autostart": { args: boolean; return: boolean };
  "app:screenshot-permission": {
    args: void;
    return: { canCapture: boolean; reason?: string };
  };
  "app:open-screenshot-settings": { args: void; return: void };
}

export interface IpcOnChannels {
  "status:update": AppState;
  "ip:warning": { warning: boolean };
  "sync:status": { pending: number };
  "auth:error": { message: string };
  "screenshot:permission": { canCapture: boolean; reason?: string };
}
