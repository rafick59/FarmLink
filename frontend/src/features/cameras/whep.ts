/**
 * A small WHEP client (WebRTC-HTTP Egress Protocol), as MediaMTX serves it: no library,
 * nothing from the internet (no STUN server: the farm network is enough).
 */

export class LiveRefused extends Error {}
export class LiveUnavailable extends Error {}

export type WhepSession = { close: () => void };

type Options = {
  onTrack: (stream: MediaStream) => void;
  /** The connection dropped after having worked (network, camera off…). */
  onCut: () => void;
  gatherMilliseconds?: number;
};

/** Waits until the browser has listed its own addresses (or a short delay has passed). */
function gathered(pc: RTCPeerConnection, limit: number): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      pc.removeEventListener("icegatheringstatechange", check);
      window.clearTimeout(timer);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === "complete") done();
    };
    const timer = window.setTimeout(done, limit);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/** MediaMTX 1.9 answers 400 for a refused viewer too: only its message tells. */
export async function whepError(response: Response): Promise<Error> {
  let message = "";
  try {
    message = String(((await response.json()) as { error?: unknown }).error ?? "");
  } catch {
    message = "";
  }
  if (response.status === 401 || response.status === 403 || message.startsWith("authentication failed")) {
    return new LiveRefused(message);
  }
  return new LiveUnavailable(message || `HTTP ${response.status}`);
}

export async function openWhep(url: string, options: Options): Promise<WhepSession> {
  const pc = new RTCPeerConnection({ iceServers: [] });
  let sessionUrl: string | null = null;
  let closed = false;
  let playing = false;
  const close = () => {
    if (closed) return;
    closed = true;
    pc.close();
    // Tells the gateway at once (otherwise it notices after a few seconds).
    if (sessionUrl) void fetch(sessionUrl, { method: "DELETE" }).catch(() => undefined);
  };
  try {
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.addTransceiver("audio", { direction: "recvonly" });
    // One stream for all the tracks: the gateway sends them one by one, without a stream id.
    const stream = new MediaStream();
    pc.ontrack = (event) => {
      playing = true;
      stream.addTrack(event.track);
      options.onTrack(stream);
    };
    pc.onconnectionstatechange = () => {
      if (!closed && playing && ["failed", "disconnected", "closed"].includes(pc.connectionState)) {
        options.onCut();
      }
    };
    await pc.setLocalDescription(await pc.createOffer());
    await gathered(pc, options.gatherMilliseconds ?? 1500);
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: pc.localDescription?.sdp ?? "",
      });
    } catch (error) {
      throw new LiveUnavailable(error instanceof Error ? error.message : "network");
    }
    if (response.status !== 201) throw await whepError(response);
    const location = response.headers.get("Location");
    sessionUrl = location ? new URL(location, url).toString() : null;
    await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
    return { close };
  } catch (error) {
    close();
    throw error;
  }
}
