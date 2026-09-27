import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { FarmTask } from "../../api/tasksApi";
import "../../i18n";
import type { User } from "../../types/auth";
import { useNotificationText } from "../notifications/useNotificationText";
import { canManageTask, isMyTask, usesTasks, whatsappLink } from "./taskHelpers";

function account(id: string, roles: string[], superuser = false): User {
  return {
    id,
    email: `${id}@farm.tn`,
    full_name: id,
    is_active: true,
    is_superuser: superuser,
    roles: roles.map((name, index) => ({ id: String(index), name })),
  };
}

const task = { id: "t1", assigned_by: "manager", assigned_to: "worker" } as FarmTask;

describe("task rights", () => {
  it("gives the task page to owners, managers, workers and the administrator only", () => {
    expect(usesTasks(account("w", ["FARM_WORKER"]))).toBe(true);
    expect(usesTasks(account("a", [], true))).toBe(true);
    expect(usesTasks(account("v", ["VETERINARIAN"]))).toBe(false);
    expect(usesTasks(account("r", ["READ_ONLY"]))).toBe(false);
  });

  it("lets the giver and the owner change a task, and only the assignee do it", () => {
    expect(canManageTask(task, account("manager", ["FARM_MANAGER"]), "FARM_MANAGER")).toBe(true);
    expect(canManageTask(task, account("owner", ["FARM_OWNER"]), "FARM_OWNER")).toBe(true);
    expect(canManageTask(task, account("other", ["FARM_MANAGER"]), "FARM_MANAGER")).toBe(false);
    expect(canManageTask(task, account("worker", ["FARM_WORKER"]), "FARM_WORKER")).toBe(false);
    expect(isMyTask(task, account("worker", ["FARM_WORKER"]))).toBe(true);
    expect(isMyTask(task, account("manager", ["FARM_MANAGER"]))).toBe(false);
  });
});

describe("WhatsApp link", () => {
  it("keeps only the digits of the phone and encodes the message", () => {
    expect(whatsappLink("+216 20 123 456", "Traire à 6h & nettoyer")).toBe(
      "https://wa.me/21620123456?text=Traire%20%C3%A0%206h%20%26%20nettoyer",
    );
    expect(whatsappLink(null, "x")).toBe("https://wa.me/?text=x");
  });
});

describe("notification text", () => {
  it("writes a readable title and body from the notification data", () => {
    const describe = renderHook(() => useNotificationText()).result.current;
    const assigned = describe({
      kind: "TASK_ASSIGNED",
      data: { title: "Nettoyer l'auge", due_date: "2026-09-28", due_time: "07:30:00", priority: "URGENT" },
    });
    expect(assigned.title).toBe("Nouvelle tâche pour vous");
    expect(assigned.body).toContain("Nettoyer l'auge");
    expect(assigned.body).toContain("07:30");
    expect(assigned.body).toContain("Urgent");
    const diagnosis = describe({ kind: "VET_DIAGNOSIS", data: { animal: "TN-001", diagnosis: "MASTITIS", by: "Dr Vito" } });
    expect(diagnosis.body).toBe("TN-001 : Mammite — Dr Vito");
  });
});
