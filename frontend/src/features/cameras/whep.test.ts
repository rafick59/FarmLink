import { describe, expect, it } from "vitest";

import { LiveRefused, LiveUnavailable, whepError } from "./whep";

const answer = (status: number, body: unknown) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status });

describe("the live gateway's answers", () => {
  it("tells a refused viewer apart (MediaMTX 1.9 says 400 with its message)", async () => {
    const refused = await whepError(answer(400, { error: "authentication failed: server replied with code 401" }));
    expect(refused).toBeInstanceOf(LiveRefused);
    expect(await whepError(answer(401, ""))).toBeInstanceOf(LiveRefused);
  });

  it("anything else means the video cannot be had now", async () => {
    expect(await whepError(answer(404, { error: "no stream is available on path" }))).toBeInstanceOf(LiveUnavailable);
    expect(await whepError(answer(400, { error: "SetRemoteDescription called with no ice-ufrag" }))).toBeInstanceOf(LiveUnavailable);
    const broken = await whepError(answer(502, "not json"));
    expect(broken).toBeInstanceOf(LiveUnavailable);
    expect(broken.message).toBe("HTTP 502");
  });
});
