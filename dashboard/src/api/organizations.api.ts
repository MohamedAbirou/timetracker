import type { ApiKeyItem, Invitation, Member, Organization } from "@/types";
import client from "./client";

// ── Organization CRUD ────────────────────────────────────────

type CreateOrganizationResponse =
  | {
      status: "created";
      token: string;
      organization: Organization;
    }
  | {
      status: "checkout";
      checkoutUrl: string;
      organization: Organization;
    };

export async function createOrganizationApi(body: {
  name: string;
  timezone?: string;
  planId: string;
  seatCount?: number;
}) {
  const { data } = await client.post<CreateOrganizationResponse>(
    "/organizations",
    body,
  );
  return data;
}

export async function listOrganizationsApi() {
  const { data } = await client.get<{ organizations: Organization[] }>(
    "/organizations",
  );
  return data.organizations;
}

export async function getOrganizationApi(orgId: string) {
  const { data } = await client.get<{ organization: Organization }>(
    `/organizations/${orgId}`,
  );
  return data.organization;
}

export async function updateOrganizationApi(
  orgId: string,
  body: { name?: string; timezone?: string; logoUrl?: string },
) {
  const { data } = await client.patch(`/organizations/${orgId}`, body);
  return data;
}

export async function deleteOrganizationApi(orgId: string) {
  await client.delete(`/organizations/${orgId}`);
}

// ── Members ──────────────────────────────────────────────────

export async function listMembersApi(orgId: string) {
  const { data } = await client.get<{ members: Member[] }>(
    `/organizations/${orgId}/members`,
  );
  return data.members;
}

export async function updateMemberApi(
  orgId: string,
  userId: number,
  body: { role?: string; isActive?: boolean; jobTitle?: string | null },
) {
  const { data } = await client.patch(
    `/organizations/${orgId}/members/${userId}`,
    body,
  );
  return data;
}

export async function removeMemberApi(orgId: string, userId: number) {
  await client.delete(`/organizations/${orgId}/members/${userId}`);
}

// ── Invitations ──────────────────────────────────────────────

export async function createInvitationApi(
  orgId: string,
  body: { email: string; role?: string },
) {
  const { data } = await client.post<{
    invitation: Invitation;
    invitationUrl: string;
    emailSent: boolean;
  }>(`/organizations/${orgId}/invitations`, body);
  return data;
}

export async function listInvitationsApi(orgId: string) {
  const { data } = await client.get<{ invitations: Invitation[] }>(
    `/organizations/${orgId}/invitations`,
  );
  return data.invitations;
}

export async function revokeInvitationApi(orgId: string, invitationId: string) {
  await client.delete(`/organizations/${orgId}/invitations/${invitationId}`);
}

// ── API Keys ─────────────────────────────────────────────────

export async function createApiKeyApi(
  orgId: string,
  body: { name: string; scopes: string[] },
) {
  const { data } = await client.post(`/organizations/${orgId}/api-keys`, body);
  return data;
}

export async function listApiKeysApi(orgId: string) {
  const { data } = await client.get<{ apiKeys: ApiKeyItem[] }>(
    `/organizations/${orgId}/api-keys`,
  );
  return data.apiKeys;
}

export async function revokeApiKeyApi(orgId: string, keyId: string) {
  await client.delete(`/organizations/${orgId}/api-keys/${keyId}`);
}
