import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const KEPT_MS = 5 * 60_000;
const PUBLIC_ADDRESS = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
export type Share = { put: (data: Buffer, type: "image/jpeg" | "audio/mpeg") => string | null; stop: () => void };

/**
 * WhatsApp can only be sent a picture by giving it a link. This serves single files under names nobody can guess, for five
 * minutes, through a Cloudflare tunnel. Nothing else on this laptop can be reached through it.
 */
export async function openShare(): Promise<Share> {
  const files = new Map<string, { data: Buffer; type: string }>();
  const server = createServer((request, response) => {
    const file = request.method === "GET" || request.method === "HEAD" ? files.get(request.url ?? "") : undefined;
    if (!file) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": file.type, "Content-Length": file.data.length, "Cache-Control": "no-store" }).end(request.method === "HEAD" ? undefined : file.data);
  });
  await new Promise<void>((ready, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ready); });

  let address: string | null = null;
  const { port } = server.address() as AddressInfo;
  const tunnel = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--config", "/dev/null", "--url", `http://127.0.0.1:${port}`], { stdio: ["ignore", "ignore", "pipe"] });
  tunnel.stderr.on("data", (chunk) => { address ??= PUBLIC_ADDRESS.exec(String(chunk))?.[0] ?? null; });
  tunnel.on("error", () => console.warn("cloudflared isn't installed, so WhatsApp gets text without pictures."));
  tunnel.on("close", () => { address = null; });

  return {
    /** The link to a file, or null while there is no tunnel. */
    put(data, type) {
      if (!address) return null;
      const path = `/${crypto.randomUUID()}.${type === "image/jpeg" ? "jpg" : "mp3"}`;
      files.set(path, { data, type });
      setTimeout(() => files.delete(path), KEPT_MS).unref();
      return address + path;
    },
    stop() { tunnel.kill(); server.close(); server.closeAllConnections(); },
  };
}
