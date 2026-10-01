import { AxiosError, AxiosHeaders } from "axios";
import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { zoneDeleteMessage } from "./zoneErrors";

const t = ((key: string, values?: Record<string, string>) => (values ? `${key} ${JSON.stringify(values)}` : key)) as unknown as TFunction;
const refused = (status: number, detail: string) =>
  new AxiosError("refused", String(status), undefined, undefined, {
    status,
    statusText: "",
    data: { detail },
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe("why a zone was not deleted", () => {
  it("names the camera lines and places that use it", () => {
    expect(zoneDeleteMessage(refused(409, "Zone used by camera drawing(s): Porte nord (Entrée), Auge (Sud)"), t)).toBe(
      'farmDetail.zoneUsedByLines {"lines":"Porte nord (Entrée), Auge (Sud)"}',
    );
  });

  it("names the cameras watching it", () => {
    expect(zoneDeleteMessage(refused(409, "Zone used by camera drawing(s): watched zone (Étable nord)"), t)).toBe(
      'farmDetail.zoneUsedByLines {"lines":"farmDetail.watchedZone (Étable nord)"}',
    );
  });

  it("says when the camera service cannot tell, or when it is the last zone", () => {
    expect(zoneDeleteMessage(refused(503, "Camera service unreachable"), t)).toBe("farmDetail.zoneCameraServiceDown");
    expect(zoneDeleteMessage(refused(422, "Every farm must keep at least one zone"), t)).toBe("farmDetail.zoneDeleteError");
    expect(zoneDeleteMessage(new Error("network"), t)).toBe("farmDetail.zoneDeleteFailed");
  });
});
