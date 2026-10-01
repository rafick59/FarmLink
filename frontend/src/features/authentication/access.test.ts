import { describe, expect, it } from "vitest";

import type { User } from "../../types/auth";
import { canVisit, homePath, isReadOnly, isVeterinarianOnly, seesEvents } from "./access";

function account(roles: string[], superuser = false): User {
  return {
    id: "u1",
    email: "u@farm.tn",
    full_name: "Test",
    is_active: true,
    is_superuser: superuser,
    roles: roles.map((name, index) => ({ id: String(index), name })),
  };
}

describe("veterinarian space", () => {
  const vet = account(["VETERINARIAN"]);

  it("gives a veterinarian-only account the animals and alerts pages", () => {
    expect(isVeterinarianOnly(vet)).toBe(true);
    expect(homePath(vet)).toBe("/records");
    expect(canVisit(vet, "/animals")).toBe(true);
    expect(canVisit(vet, "/animals/1234")).toBe(true);
    // The animal's record (diagnoses, treatments, registers) is the vet's working screen.
    expect(canVisit(vet, "/records")).toBe(true);
    expect(canVisit(vet, "/records/1234")).toBe(true);
    expect(canVisit(vet, "/alerts")).toBe(true);
    expect(canVisit(vet, "/profile")).toBe(true);
    expect(canVisit(vet, "/calendar")).toBe(true);
  });

  it("keeps the infrastructure away from an employee", () => {
    const worker = account(["FARM_WORKER"]);
    expect(canVisit(worker, "/infrastructure")).toBe(false);
    expect(canVisit(worker, "/records")).toBe(true);
    // Also a manager elsewhere: that farm's devices stay visible.
    expect(canVisit(account(["FARM_WORKER", "FARM_MANAGER"]), "/infrastructure")).toBe(true);
  });

  it("keeps the other pages away from the veterinarian", () => {
    for (const path of ["/dashboard", "/farms", "/farms/1", "/infrastructure", "/users", "/animals/births/new"]) {
      expect(canVisit(vet, path)).toBe(false);
    }
    expect(canVisit(vet, "/animalsX")).toBe(false);
  });

  it("leaves the full application to mixed roles and administrators", () => {
    const vetAndOwner = account(["VETERINARIAN", "FARM_OWNER"]);
    expect(isVeterinarianOnly(vetAndOwner)).toBe(false);
    expect(canVisit(vetAndOwner, "/infrastructure")).toBe(true);
    expect(homePath(account(["FARM_MANAGER"]))).toBe("/dashboard");
    expect(isVeterinarianOnly(account(["VETERINARIAN"], true))).toBe(false);
    expect(isVeterinarianOnly(null)).toBe(false);
  });

  it("recognises read-only accounts", () => {
    expect(isReadOnly(account(["READ_ONLY"]))).toBe(true);
    expect(isReadOnly(vet)).toBe(false);
  });
});

describe("events page", () => {
  it("is the owner's and the administrator's, not the manager's", () => {
    expect(seesEvents(account(["FARM_OWNER"]))).toBe(true);
    expect(seesEvents(account([], true))).toBe(true);
    expect(seesEvents(account(["SYSTEM_ADMIN"]))).toBe(true);
    for (const role of ["FARM_MANAGER", "FARM_WORKER", "VETERINARIAN", "READ_ONLY"]) {
      expect(seesEvents(account([role]))).toBe(false);
    }
    expect(seesEvents(null)).toBe(false);
  });
});
