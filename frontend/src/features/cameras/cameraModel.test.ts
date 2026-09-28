import { describe, expect, it } from "vitest";

import type { Camera } from "../../api/camerasApi";
import { matchesSearch } from "../search/searchText";
import { emptyForm, formOf, formProblem, payloadOf, visibleCameras } from "./cameraModel";

const saved = {
  id: "c1",
  sector_id: "s1",
  nom: "Étable nord",
  marque: "Axis",
  modele: null,
  emplacement: "Au-dessus de l'auge",
  rtsp_host: "192.168.1.20",
  rtsp_port: 554,
  rtsp_path: "/stream1",
  rtsp_username: "admin",
  has_password: true,
  transport: "tcp",
} as Camera;

describe("camera form", () => {
  it("says what is missing, and refuses a full address in the host field", () => {
    expect(formProblem(emptyForm(), true)).toBe("cameras.missing.sector");
    expect(formProblem({ ...emptyForm("s1"), nom: "A" }, true)).toBe("cameras.missing.name");
    expect(formProblem({ ...emptyForm("s1"), nom: "Étable" }, true)).toBe("cameras.missing.host");
    expect(formProblem({ ...emptyForm("s1"), rtsp_host: "rtsp://cam/stream" }, false)).toBe("cameras.missing.hostOnly");
    expect(formProblem({ ...emptyForm("s1"), rtsp_host: "cam", rtsp_port: "70000" }, false)).toBe("cameras.missing.port");
    expect(formProblem({ ...emptyForm("s1"), nom: "Étable", rtsp_host: "192.168.1.20" }, true)).toBeNull();
  });

  it("never shows the saved password and keeps it when nothing is typed", () => {
    const form = formOf(saved);
    expect(form.rtsp_password).toBe("");
    const kept = payloadOf(form);
    expect(kept).not.toHaveProperty("rtsp_password");
    expect(kept).not.toHaveProperty("clear_password");
    expect(payloadOf({ ...form, rtsp_password: "nouveau" }).rtsp_password).toBe("nouveau");
    expect(payloadOf({ ...form, clear_password: true }).clear_password).toBe(true);
    expect(payloadOf({ ...form, modele: "  " }).modele).toBeNull();
  });

  it("lists the cameras of a sector matching the search, in name order", () => {
    const cameras = [
      { ...saved, id: "2", nom: "Parcours", sector_id: "s2", emplacement: "Portail" },
      saved,
      { ...saved, id: "3", nom: "Salle de traite", marque: "Hikvision" },
    ];
    expect(visibleCameras(cameras, "", "", matchesSearch).map((c) => c.nom)).toEqual(["Étable nord", "Parcours", "Salle de traite"]);
    expect(visibleCameras(cameras, "s1", "", matchesSearch).map((c) => c.nom)).toEqual(["Étable nord", "Salle de traite"]);
    expect(visibleCameras(cameras, "", "portail", matchesSearch).map((c) => c.nom)).toEqual(["Parcours"]);
  });
});
