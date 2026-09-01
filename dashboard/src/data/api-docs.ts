export interface ApiParameter {
  name: string;
  type: string;
  required: boolean;
  description: string;
  in: "query" | "path" | "header" | "body";
  example?: string;
}

export interface ApiEndpoint {
  id: string;
  name: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  scope: string;
  description: string;
  parameters?: ApiParameter[];
  requestBody?: string;
  responseExample: string;
  samplePathParams?: Record<string, string | number>;
  sampleQuery?: Record<string, string | number>;
  sampleHeaders?: Record<string, string>;
  successStatus?: string;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

const apiKeyHeader: ApiParameter = {
  name: "X-API-Key",
  type: "string",
  required: true,
  description: "Organization API key created in Tracker settings.",
  in: "header",
  example: "azora_<your-key>",
};

const crmEmployeeHeader: ApiParameter = {
  name: "X-CRM-EMPLOYEE-ID",
  type: "string",
  required: true,
  description: "The employee ID from your CRM to act on behalf of.",
  in: "header",
  example: "101",
};

export const apiDocs: Record<string, ApiEndpoint[]> = {
  Authentication: [
    {
      id: "auth-header",
      name: "API Key Authentication",
      method: "GET",
      path: "*",
      scope: "N/A",
      description:
        "All client-v1 requests use X-API-Key. Attendance write and self-service attendance read routes also require X-CRM-EMPLOYEE-ID.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-API-Key": "azora_<your-key>",
        "X-CRM-EMPLOYEE-ID": "101",
      },
      responseExample: json({
        headers: {
          "X-API-Key": "azora_<your-key>",
          "X-CRM-EMPLOYEE-ID": "101",
        },
      }),
    },
  ],
  Users: [
    {
      id: "list-users",
      name: "List Users",
      method: "GET",
      path: "/client/v1/users",
      scope: "users:read",
      description:
        "List active users in the target organization. Pass crm_company_id when one master CRM key needs to inspect a specific CRM-managed company.",
      parameters: [
        apiKeyHeader,
        {
          name: "crm_company_id",
          type: "number",
          required: false,
          description:
            "Route the request to a specific CRM-managed organization.",
          in: "query",
          example: "12",
        },
      ],
      sampleQuery: { crm_company_id: 12 },
      responseExample: json({
        users: [
          {
            id: 14,
            crmEmployeeId: 101,
            email: "john@example.com",
            fullName: "John Doe",
            jobTitle: "Lead Developer",
            role: "MEMBER",
            systemRole: "MEMBER",
            isActive: true,
          },
        ],
      }),
    },
    {
      id: "create-user",
      name: "Create User",
      method: "POST",
      path: "/client/v1/users",
      scope: "users:write",
      description:
        "Create or upsert a user in Tracker. CamelCase and snake_case CRM fields are both accepted. When crmCompanyId is provided, the user is routed to that CRM-managed organization.",
      parameters: [apiKeyHeader],
      requestBody: json({
        email: "newuser@example.com",
        fullName: "New User",
        jobTitle: "QA Engineer",
        role: "MEMBER",
        crmEmployeeId: 205,
        crmCompanyId: 12,
        crmCompanyName: "Azora Media",
      }),
      responseExample: json({
        user: {
          id: 55,
          crmEmployeeId: 205,
          email: "newuser@example.com",
          fullName: "New User",
          jobTitle: "QA Engineer",
          role: "MEMBER",
          systemRole: "MEMBER",
          isActive: true,
        },
      }),
      successStatus: "201 Created",
    },
    {
      id: "get-user",
      name: "Get User",
      method: "GET",
      path: "/client/v1/users/:id",
      scope: "users:read",
      description:
        "Fetch one user by Tracker user ID. You can also provide crm_company_id to resolve the organization when one API key manages multiple CRM companies.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
        {
          name: "crm_company_id",
          type: "number",
          required: false,
          description:
            "Optional CRM company override for master-key integrations.",
          in: "query",
          example: "12",
        },
      ],
      samplePathParams: { id: 55 },
      sampleQuery: { crm_company_id: 12 },
      responseExample: json({
        user: {
          id: 55,
          crmEmployeeId: 205,
          email: "newuser@example.com",
          fullName: "New User",
          jobTitle: "QA Engineer",
          avatarUrl: null,
          role: "MEMBER",
          systemRole: "MEMBER",
          isActive: true,
        },
      }),
    },
    {
      id: "update-user",
      name: "Update User",
      method: "PATCH",
      path: "/client/v1/users/:id",
      scope: "users:write",
      description:
        "Update a tracked user. The endpoint also accepts crm_employee_id as a query parameter so CRM sync jobs can target a user without knowing Tracker's internal ID.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description:
            "Tracker user ID. For CRM sync helpers, any numeric placeholder is acceptable when crm_employee_id is also provided.",
          in: "path",
          example: "55",
        },
        {
          name: "crm_company_id",
          type: "number",
          required: false,
          description:
            "Optional CRM company override for master-key integrations.",
          in: "query",
          example: "12",
        },
        {
          name: "crm_employee_id",
          type: "number",
          required: false,
          description:
            "Optional CRM employee lookup when you don't know the Tracker user ID.",
          in: "query",
          example: "205",
        },
      ],
      samplePathParams: { id: 55 },
      sampleQuery: { crm_company_id: 12, crm_employee_id: 205 },
      requestBody: json({
        fullName: "Updated Name",
        jobTitle: "Engineering Manager",
        role: "ADMIN",
      }),
      responseExample: json({
        user: {
          id: 55,
          crmEmployeeId: 205,
          email: "newuser@example.com",
          fullName: "Updated Name",
          jobTitle: "Engineering Manager",
          role: "ADMIN",
          systemRole: "ADMIN",
          isActive: true,
        },
      }),
    },
    {
      id: "delete-user",
      name: "Delete User",
      method: "DELETE",
      path: "/client/v1/users/:id",
      scope: "users:write",
      description:
        "Deactivate a user's membership in the target organization. CRM sync jobs can target a membership directly with crm_company_id and crm_employee_id.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description:
            "Tracker user ID. Use any numeric placeholder when crm_employee_id is supplied.",
          in: "path",
          example: "55",
        },
        {
          name: "crm_company_id",
          type: "number",
          required: false,
          description:
            "Optional CRM company override for master-key integrations.",
          in: "query",
          example: "12",
        },
        {
          name: "crm_employee_id",
          type: "number",
          required: false,
          description:
            "Optional CRM employee lookup when you don't know the Tracker user ID.",
          in: "query",
          example: "205",
        },
      ],
      samplePathParams: { id: 55 },
      sampleQuery: { crm_company_id: 12, crm_employee_id: 205 },
      responseExample: json({
        status: "success",
        message: "User deleted successfully",
        user: {
          id: 55,
          isActive: false,
        },
      }),
    },
  ],
  Activities: [
    {
      id: "user-activity",
      name: "Get User Activity",
      method: "GET",
      path: "/client/v1/users/:id/activity",
      scope: "activities:read",
      description:
        "Fetch raw activity rows for a Tracker user. The endpoint accepts from/to and startDate/endDate aliases.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
        {
          name: "startDate",
          type: "string",
          required: true,
          description:
            "Inclusive start date/time. from is accepted as an alias.",
          in: "query",
          example: "2026-04-01T00:00:00Z",
        },
        {
          name: "endDate",
          type: "string",
          required: true,
          description: "Inclusive end date/time. to is accepted as an alias.",
          in: "query",
          example: "2026-04-30T23:59:59Z",
        },
      ],
      samplePathParams: { id: 55 },
      sampleQuery: {
        startDate: "2026-04-01T00:00:00Z",
        endDate: "2026-04-30T23:59:59Z",
      },
      responseExample: json({
        activities: [
          {
            id: 1001,
            timestamp: "2026-04-27T10:00:00.000Z",
            app: "VS Code",
            title: "index.ts",
            productivityScore: 93,
            inputType: "keyboard",
            device: { id: "laptop-01", platform: "windows" },
          },
        ],
      }),
    },
    {
      id: "activity-by-crm",
      name: "Get Activity by CRM ID",
      method: "GET",
      path: "/client/v1/activity/user/:crmEmployeeId",
      scope: "activities:read",
      description:
        "Fetch the CRM-style daily activity payload for one employee using your CRM employee ID.",
      parameters: [
        apiKeyHeader,
        {
          name: "crmEmployeeId",
          type: "number",
          required: true,
          description: "Employee ID from your CRM.",
          in: "path",
          example: "205",
        },
        {
          name: "date",
          type: "string",
          required: true,
          description: "Day to inspect in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-27",
        },
      ],
      samplePathParams: { crmEmployeeId: 205 },
      sampleQuery: { date: "2026-04-27" },
      responseExample: json({
        employee: {
          id: 55,
          fullName: "New User",
          jobTitle: "Engineering Manager",
          photo: null,
          isCheckedIn: true,
          isCurrentlyPaused: false,
        },
        date: "2026-04-27",
        attendance: {
          id: 0,
          totalWorkedSeconds: 25200,
          totalPausedSeconds: 900,
          isLegacy: false,
        },
        events: [
          {
            id: 4001,
            action: "check_in",
            timestamp: "2026-04-27T05:00:00.000Z",
            ip: "203.0.113.8",
            location: "HQ",
          },
        ],
        activities: [
          {
            id: 1001,
            timestamp: "2026-04-27T10:00:00.000Z",
            app: "VS Code",
            windowTitle: "index.ts",
            input: "keyboard",
            activityPercent: 93,
            displayName: "VS Code",
            category: "Development",
          },
        ],
        screenshots: [
          {
            id: 501,
            timestamp: "2026-04-27T10:15:00.000Z",
            screenshotUrl: "https://storage.example.com/shot.jpg",
            displayId: "1",
          },
        ],
        summary: {
          totalWorkedSeconds: 25200,
          totalPausedSeconds: 900,
          totalActiveMinutes: 360,
          totalIdleMinutes: 25,
          avgActivityPercent: 87,
          totalScreenshots: 8,
        },
      }),
    },
    {
      id: "team-activity",
      name: "Get Team Activity",
      method: "GET",
      path: "/client/v1/activity/team",
      scope: "activities:read",
      description:
        "Fetch the CRM-style daily team summary for the target organization.",
      parameters: [
        apiKeyHeader,
        {
          name: "date",
          type: "string",
          required: true,
          description: "Day to inspect in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-27",
        },
      ],
      sampleQuery: { date: "2026-04-27" },
      responseExample: json({
        date: "2026-04-27",
        employees: [
          {
            id: 55,
            fullName: "New User",
            jobTitle: "Engineering Manager",
            photo: null,
            totalWorkedSeconds: 25200,
            totalPausedSeconds: 900,
            avgActivityPercent: 87,
            isCheckedIn: true,
            isCurrentlyPaused: false,
            eventCount: 240,
          },
        ],
      }),
    },
    {
      id: "user-screenshots",
      name: "Get User Screenshots",
      method: "GET",
      path: "/client/v1/users/:id/screenshots",
      scope: "screenshots:read",
      description:
        "Fetch screenshot metadata for a Tracker user. The endpoint accepts from/to and startDate/endDate aliases.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
        {
          name: "startDate",
          type: "string",
          required: true,
          description:
            "Inclusive start date/time. from is accepted as an alias.",
          in: "query",
          example: "2026-04-01T00:00:00Z",
        },
        {
          name: "endDate",
          type: "string",
          required: true,
          description: "Inclusive end date/time. to is accepted as an alias.",
          in: "query",
          example: "2026-04-30T23:59:59Z",
        },
      ],
      samplePathParams: { id: 55 },
      sampleQuery: {
        startDate: "2026-04-01T00:00:00Z",
        endDate: "2026-04-30T23:59:59Z",
      },
      responseExample: json({
        screenshots: [
          {
            id: 501,
            url: "https://storage.example.com/shot.jpg",
            createdAt: "2026-04-27T10:15:00.000Z",
            activityLevel: null,
            device: { id: "laptop-01", platform: "windows" },
          },
        ],
      }),
    },
  ],
  Attendance: [
    {
      id: "attendance-logs",
      name: "Get Attendance Logs",
      method: "GET",
      path: "/client/v1/attendance-logs",
      scope: "attendance:read",
      description:
        "Fetch raw attendance events across the organization. startDate/endDate are accepted and normalized to the backend's from/to filters.",
      parameters: [
        apiKeyHeader,
        {
          name: "startDate",
          type: "string",
          required: true,
          description:
            "Inclusive start date/time. from is accepted as an alias.",
          in: "query",
          example: "2026-04-01T00:00:00Z",
        },
        {
          name: "endDate",
          type: "string",
          required: true,
          description: "Inclusive end date/time. to is accepted as an alias.",
          in: "query",
          example: "2026-04-30T23:59:59Z",
        },
      ],
      sampleQuery: {
        startDate: "2026-04-01T00:00:00Z",
        endDate: "2026-04-30T23:59:59Z",
      },
      responseExample: json({
        logs: [
          {
            id: 4001,
            userId: 55,
            fullName: "New User",
            type: "CLOCK_IN",
            timestamp: "2026-04-27T05:00:00.000Z",
            location: "HQ",
            metadata: {
              ip: "203.0.113.8",
              location: "HQ",
              note: null,
            },
          },
        ],
      }),
    },
    {
      id: "attendance-status",
      name: "Get Attendance Status",
      method: "GET",
      path: "/client/v1/attendance/status",
      scope: "attendance:read",
      description: "Check the current attendance state for one CRM employee.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      responseExample: json({
        isClockedIn: true,
        isOnBreak: false,
        lastAction: "CLOCK_IN",
        actionTime: "2026-04-27T05:00:00.000Z",
        totalActiveSeconds: 14400,
        checkInTime: "2026-04-27T05:00:00.000Z",
        checkOutTime: null,
      }),
    },
    {
      id: "attendance-history",
      name: "Get Attendance History",
      method: "GET",
      path: "/client/v1/attendance/history",
      scope: "attendance:read",
      description:
        "Fetch attendance history for the acting CRM employee. This endpoint requires X-CRM-EMPLOYEE-ID and supports startDate/endDate.",
      parameters: [
        apiKeyHeader,
        crmEmployeeHeader,
        {
          name: "startDate",
          type: "string",
          required: true,
          description: "Start of the history range in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-01",
        },
        {
          name: "endDate",
          type: "string",
          required: true,
          description: "End of the history range in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-30",
        },
      ],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      sampleQuery: {
        startDate: "2026-04-01",
        endDate: "2026-04-30",
      },
      responseExample: json({
        history: [
          {
            date: "2026-04-27",
            employee: {
              id: 55,
              fullName: "New User",
              jobTitle: "Engineering Manager",
            },
            clockIn: "2026-04-27T05:00:00.000Z",
            clockOut: "2026-04-27T13:00:00.000Z",
            totalWorkedSeconds: 25200,
            totalPausedSeconds: 900,
            status: "complete",
          },
        ],
      }),
    },
    {
      id: "clock-in",
      name: "Clock In",
      method: "POST",
      path: "/client/v1/attendance/clock-in",
      scope: "attendance:write",
      description:
        "Create a clock-in event for the CRM employee identified by X-CRM-EMPLOYEE-ID.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      requestBody: json({
        note: "Started shift",
        location: "HQ",
      }),
      responseExample: json({
        status: "success",
        message: "Employee successfully clocked in.",
        entry: {
          id: 4001,
          type: "CLOCK_IN",
          timestamp: "2026-04-27T05:00:00.000Z",
          location: "HQ",
        },
      }),
    },
    {
      id: "clock-out",
      name: "Clock Out",
      method: "POST",
      path: "/client/v1/attendance/clock-out",
      scope: "attendance:write",
      description:
        "Create a clock-out event for the CRM employee identified by X-CRM-EMPLOYEE-ID.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      requestBody: json({
        note: "Ended shift",
        location: "HQ",
      }),
      responseExample: json({
        status: "success",
        message: "Employee successfully clocked out.",
        entry: {
          id: 4002,
          type: "CLOCK_OUT",
          timestamp: "2026-04-27T13:00:00.000Z",
          location: "HQ",
        },
      }),
    },
    {
      id: "break-start",
      name: "Start Break",
      method: "POST",
      path: "/client/v1/attendance/break-start",
      scope: "attendance:write",
      description:
        "Create a break-start event for the CRM employee identified by X-CRM-EMPLOYEE-ID.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      requestBody: json({
        note: "Lunch break",
      }),
      responseExample: json({
        status: "success",
        message: "Break session started.",
        entry: {
          id: 4003,
          type: "BREAK_START",
          timestamp: "2026-04-27T09:00:00.000Z",
          location: null,
        },
      }),
    },
    {
      id: "break-end",
      name: "End Break",
      method: "POST",
      path: "/client/v1/attendance/break-end",
      scope: "attendance:write",
      description:
        "Create a break-end event for the CRM employee identified by X-CRM-EMPLOYEE-ID.",
      parameters: [apiKeyHeader, crmEmployeeHeader],
      sampleHeaders: {
        "X-CRM-EMPLOYEE-ID": "101",
      },
      requestBody: json({
        note: "Back from lunch",
      }),
      responseExample: json({
        status: "success",
        message: "Break ended. Resuming active work tracking.",
        entry: {
          id: 4004,
          type: "BREAK_END",
          timestamp: "2026-04-27T09:30:00.000Z",
          location: null,
        },
      }),
    },
    {
      id: "employee-attendance",
      name: "Get Employee Attendance",
      method: "GET",
      path: "/client/v1/attendance/employee/:crmEmployeeId",
      scope: "attendance:read",
      description: "Admin-style attendance range lookup by CRM employee ID.",
      parameters: [
        apiKeyHeader,
        {
          name: "crmEmployeeId",
          type: "number",
          required: true,
          description: "Employee ID from your CRM.",
          in: "path",
          example: "205",
        },
        {
          name: "startDate",
          type: "string",
          required: true,
          description: "Start date in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-01",
        },
        {
          name: "endDate",
          type: "string",
          required: true,
          description: "End date in YYYY-MM-DD format.",
          in: "query",
          example: "2026-04-30",
        },
      ],
      samplePathParams: { crmEmployeeId: 205 },
      sampleQuery: { startDate: "2026-04-01", endDate: "2026-04-30" },
      responseExample: json({
        success: true,
        count: 1,
        data: [
          {
            date: "2026-04-27",
            checkinUtc: "2026-04-27T05:00:00.000Z",
            checkoutUtc: "2026-04-27T13:00:00.000Z",
            checkInIp: "203.0.113.8",
            checkOutIp: "203.0.113.8",
            checkInLocation: "HQ",
            checkOutLocation: "HQ",
            isPaused: false,
            totalPausedSeconds: 900,
          },
        ],
      }),
    },
    {
      id: "update-employee-attendance",
      name: "Update Employee Attendance",
      method: "PUT",
      path: "/client/v1/attendance/employee/:crmEmployeeId/:date",
      scope: "attendance:write",
      description:
        "Admin-style attendance correction for one CRM employee and date.",
      parameters: [
        apiKeyHeader,
        {
          name: "crmEmployeeId",
          type: "number",
          required: true,
          description: "Employee ID from your CRM.",
          in: "path",
          example: "205",
        },
        {
          name: "date",
          type: "string",
          required: true,
          description: "Target date in YYYY-MM-DD format.",
          in: "path",
          example: "2026-04-27",
        },
      ],
      samplePathParams: { crmEmployeeId: 205, date: "2026-04-27" },
      requestBody: json({
        checkInTime: "09:00",
        checkOutTime: "18:00",
        note: "Manual correction",
        reason: "Badge reader outage",
      }),
      responseExample: json({
        success: true,
        message: "Attendance updated successfully",
      }),
    },
    {
      id: "attendance-audit-logs",
      name: "Get Attendance Audit Logs",
      method: "GET",
      path: "/client/v1/attendance/audit-logs/:crmEmployeeId",
      scope: "attendance:read",
      description:
        "Fetch audit entries for attendance corrections on a CRM employee.",
      parameters: [
        apiKeyHeader,
        {
          name: "crmEmployeeId",
          type: "number",
          required: true,
          description: "Employee ID from your CRM.",
          in: "path",
          example: "205",
        },
      ],
      samplePathParams: { crmEmployeeId: 205 },
      responseExample: json({
        success: true,
        logs: [
          {
            id: 77,
            employeeId: 205,
            action: "attendance_updated",
            date: "2026-04-27",
            reason: "Badge reader outage",
            createdAt: "2026-04-27T14:00:00.000Z",
          },
        ],
      }),
    },
  ],
  "Biometrics & Devices": [
    {
      id: "list-biometrics",
      name: "List Biometrics",
      method: "GET",
      path: "/client/v1/users/:id/biometrics",
      scope: "biometrics:read",
      description: "List biometric registrations for a Tracker user.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
      ],
      samplePathParams: { id: 55 },
      responseExample: json({
        biometrics: [
          {
            id: "bio_1",
            biometricId: "bio_1",
            type: "FACE_ID",
            provider: "FACE_ID",
            signature: "ext-ref-123",
            externalBiometricRef: "ext-ref-123",
            deviceId: null,
            createdAt: "2026-04-20T12:00:00.000Z",
          },
        ],
      }),
    },
    {
      id: "register-biometric",
      name: "Register Biometric",
      method: "POST",
      path: "/client/v1/users/:id/biometrics",
      scope: "biometrics:write",
      description:
        "Register a biometric identifier for a Tracker user. You can send either type/signature or provider/externalBiometricRef.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
      ],
      samplePathParams: { id: 55 },
      requestBody: json({
        type: "FACE_ID",
        signature: "base64_encoded_template_data",
        metadata: { deviceLabel: "Front Desk" },
      }),
      responseExample: json({
        status: "success",
        biometricId: "bio_99",
        enrolledAt: "2026-04-27T10:00:00.000Z",
        biometric: {
          id: "bio_99",
          type: "FACE_ID",
          provider: "FACE_ID",
          signature: "base64_encoded_template_data",
        },
      }),
      successStatus: "201 Created",
    },
    {
      id: "remove-biometric",
      name: "Remove Biometric",
      method: "DELETE",
      path: "/client/v1/users/:id/biometrics/:bioId",
      scope: "biometrics:write",
      description: "Delete a biometric registration from the organization.",
      parameters: [
        apiKeyHeader,
        {
          name: "id",
          type: "number",
          required: true,
          description: "Tracker user ID.",
          in: "path",
          example: "55",
        },
        {
          name: "bioId",
          type: "string",
          required: true,
          description: "Biometric registration ID.",
          in: "path",
          example: "bio_99",
        },
      ],
      samplePathParams: { id: 55, bioId: "bio_99" },
      responseExample: json({
        message: "Biometric registration removed",
      }),
    },
    {
      id: "list-devices",
      name: "List Devices",
      method: "GET",
      path: "/client/v1/devices",
      scope: "users:read",
      description:
        "List devices linked to the organization or one CRM employee.",
      parameters: [
        apiKeyHeader,
        {
          name: "crmEmployeeId",
          type: "number",
          required: false,
          description:
            "Optional CRM employee filter. crm_employee_id is also accepted.",
          in: "query",
          example: "205",
        },
      ],
      sampleQuery: { crmEmployeeId: 205 },
      responseExample: json({
        devices: [
          {
            id: 91,
            name: "John's MacBook",
            deviceId: "desktop-01",
            hostname: "John's MacBook",
            os: "macOS",
            platform: "macOS",
            version: null,
            lastSeen: "2026-04-27T10:30:00.000Z",
            user: {
              id: 55,
              crmEmployeeId: 205,
              fullName: "New User",
              email: "newuser@example.com",
            },
          },
        ],
      }),
    },
    {
      id: "biometric-events",
      name: "List Biometric Events",
      method: "GET",
      path: "/client/v1/biometric-events",
      scope: "events:read",
      description:
        "List biometric event records across the organization. startDate/endDate are accepted and normalized to from/to.",
      parameters: [
        apiKeyHeader,
        {
          name: "startDate",
          type: "string",
          required: false,
          description:
            "Optional start date/time. from is accepted as an alias.",
          in: "query",
          example: "2026-04-01T00:00:00Z",
        },
        {
          name: "endDate",
          type: "string",
          required: false,
          description: "Optional end date/time. to is accepted as an alias.",
          in: "query",
          example: "2026-04-30T23:59:59Z",
        },
      ],
      sampleQuery: {
        startDate: "2026-04-01T00:00:00Z",
        endDate: "2026-04-30T23:59:59Z",
      },
      responseExample: json({
        events: [
          {
            id: 900,
            userId: 55,
            type: "CLOCK_IN",
            result: "SUCCESS",
            device: "Front Desk",
            timestamp: "2026-04-27T09:05:00.000Z",
          },
        ],
      }),
    },
    {
      id: "create-biometric-event",
      name: "Create Biometric Event",
      method: "POST",
      path: "/client/v1/biometric-event",
      scope: "attendance:write",
      description:
        "Create a biometric event. Send type as CLOCK_IN, CLOCK_OUT, BREAK_START, or BREAK_END to create an attendance log. Audit-only values such as VERIFIED are accepted and recorded without mutating attendance.",
      parameters: [apiKeyHeader],
      requestBody: json({
        userId: 55,
        type: "CLOCK_IN",
        location: "Front Desk",
        metadata: { temperature: "36.6C" },
      }),
      responseExample: json({
        status: "success",
        eventId: 88,
        timestamp: "2026-04-27T10:15:00.000Z",
        userId: 55,
        attendanceLogId: 4010,
      }),
    },
  ],
};
