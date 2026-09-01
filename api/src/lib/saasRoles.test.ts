import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  describePlatformRole,
  isPlatformOwner,
  isOrgScopedAdmin,
  normalizePlatformRoleForSaaS,
} from "./saasRoles";

describe("saas role compatibility", () => {
  it("treats legacy platform admins as platform owners", () => {
    assert.equal(isPlatformOwner("PLATFORM_ADMIN"), true);
    assert.equal(describePlatformRole("PLATFORM_ADMIN"), "platform_owner");
  });

  it("treats legacy CRM members as org-scoped admins for compatibility", () => {
    assert.equal(isOrgScopedAdmin("CRM_MEMBER"), true);
    assert.equal(describePlatformRole("CRM_MEMBER"), "org_admin");
  });

  it("keeps the SaaS-facing role labels normalized", () => {
    assert.equal(normalizePlatformRoleForSaaS("SUBSCRIBER"), "customer");
    assert.equal(
      normalizePlatformRoleForSaaS("PLATFORM_ADMIN"),
      "platform_owner",
    );
  });
});
