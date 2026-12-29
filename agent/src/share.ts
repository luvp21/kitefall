import { spawn } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Door } from "./line.ts";

const KEPT_MS = 5 * 60_000;
const PUBLIC_ADDRESS = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
const LONGEST_NAME = 20;
/** WhatsApp shows this name, but only a short one of plain letters. */
export function shortName(name: string): string {
  const ending = /\.[a-z0-9]{1,5}$/i.exec(name)?.[0] ?? "";
  const start = name.slice(0, name.length - ending.length).normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, LONGEST_NAME - ending.length).replace(/-+$/, "");
  return `${start || "file"}${ending}`;
}
export type Share = { /** The link to a file, or null while there is no tunnel. */ put: (data: Buffer, type: string, name?: string) => string | null; stop: () => void };

/**
 * WhatsApp can only be sent a picture or a document by giving it a link. This serves single files under names nobody can guess, for five
 * minutes, through a Cloudflare tunnel. If messages are brought to this laptop, their door is there too. Nothing else on it can
 * be reached that way.
 */
export async function openShare({ door, onOpen, at }: { door?: Door; /** Hears the public address once there is one. */ onOpen?: (address: string) => void; /** On a server with an address of its own, which passes it on to this port. Then no tunnel is needed. */ at?: { address: string; port: number } } = {}): Promise<Share> {
  const files = new Map<string, { data: Buffer; type: string; name: string }>();
  const server = createServer((request, response) => {
    if (door && request.url?.split("?")[0] === door.path) {
      door.handle(request, response).catch((cause) => { console.error("A message at the door could not be read:", cause.message); if (!response.headersSent) response.writeHead(400); response.end(); });
      return;
    }
    const file = request.method === "GET" || request.method === "HEAD" ? files.get(request.url ?? "") : undefined;
    if (!file) { response.writeHead(404).end(); return; }
    response.writeHead(200, { "Content-Type": file.type, "Content-Length": file.data.length, "Cache-Control": "no-store", "Content-Disposition": `inline; filename="${file.name}"` }).end(request.method === "HEAD" ? undefined : file.data);
  });
  await new Promise<void>((ready, fail) => { server.once("error", fail); server.listen(at?.port ?? 0, "127.0.0.1", ready); });

  let address: string | null = at?.address ?? null;
  const { port } = server.address() as AddressInfo;
  const tunnel = at ? null : spawn("cloudflared", ["tunnel", "--no-autoupdate", "--config", "/dev/null", "--url", `http://127.0.0.1:${port}`], { stdio: ["ignore", "ignore", "pipe"] });
  tunnel?.stderr?.on("data", (chunk) => {
    if (address) return;
    address = PUBLIC_ADDRESS.exec(String(chunk))?.[0] ?? null;
    if (address) onOpen?.(address);
  });
  tunnel?.on("error", () => console.warn(door ? "cloudflared isn't installed, so WhatsApp messages can't reach this laptop." : "cloudflared isn't installed, so WhatsApp gets text without pictures."));
  tunnel?.on("close", () => { address = null; });

  return {
    put(data, type, name = type === "image/jpeg" ? "picture.jpg" : "voice.mp3") {
      if (!address) return null;
      const given = shortName(name);
      const path = `/${crypto.randomUUID()}/${given}`;
      files.set(path, { data, type, name: given });
      setTimeout(() => files.delete(path), KEPT_MS).unref();
      return address + path;
    },
    stop() { tunnel?.kill(); server.close(); server.closeAllConnections(); },
  };
}
