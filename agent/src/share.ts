import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Door } from "./line.ts";

const KEPT_MS = 5 * 60_000;
const PUBLIC_ADDRESS = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
export type Share = { put: (data: Buffer, type: "image/jpeg" | "audio/mpeg") => string | null; stop: () => void };

/**
 * WhatsApp can only be sent a picture by giving it a link. This serves single files under names nobody can guess, for five
 * minutes, through a Cloudflare tunnel. If messages are brought to this laptop, their door is there too. Nothing else on it can
 * be reached that way.
 */
export async function openShare({ door, onOpen }: { door?: Door; /** Hears the public address once there is one. */ onOpen?: (address: string) => void } = {}): Promise<Share> {
  const files = new Map<string, { data: Buffer; type: string }>();
  const server = createServer((request, response) => {
    if (door && request.url?.split("?")[0] === door.path) {
      door.handle(request, response).catch((cause) => { console.error("A message at the door could not be read:", cause.message); if (!response.headersSent) response.writeHead(400); response.end(); });
      return;
    }
    const file = request.method === "GET" || request.method === "HEAD" ? files.get(request.url ?? "") : undefined;
    if (!file) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": file.type, "Content-Length": file.data.length, "Cache-Control": "no-store" }).end(request.method === "HEAD" ? undefined : file.data);
  });
  await new Promise<void>((ready, fail) => { server.once("error", fail); server.listen(0, "127.0.0.1", ready); });

  let address: string | null = null;
  const { port } = server.address() as AddressInfo;
  const tunnel = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--config", "/dev/null", "--url", `http://127.0.0.1:${port}`], { stdio: ["ignore", "ignore", "pipe"] });
  tunnel.stderr.on("data", (chunk) => {
    if (address) return;
    address = PUBLIC_ADDRESS.exec(String(chunk))?.[0] ?? null;
    if (address) onOpen?.(address);
  });
  tunnel.on("error", () => console.warn(door ? "cloudflared isn't installed, so WhatsApp messages can't reach this laptop." : "cloudflared isn't installed, so WhatsApp gets text without pictures."));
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
