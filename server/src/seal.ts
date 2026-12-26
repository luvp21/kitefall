import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const NONCE = 12;
const TAG = 16;
export type Seal = { close: (value: unknown) => Buffer; open: (sealed: Uint8Array) => unknown };

export const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");
export const newSecret = (bytes = 32) => randomBytes(bytes).toString("base64url");

/** Messages lie on the disk only like this, so a copy of the database says nothing without the server's secret. */
export function createSeal(secret: string): Seal {
  if (secret.length < 32) throw new Error("KITEFALL_SECRET must have at least 32 characters. Make one with: openssl rand -hex 32");
  const key = createHash("sha256").update(secret).digest();
  return {
    close(value) {
      const nonce = randomBytes(NONCE);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      return Buffer.concat([nonce, cipher.update(JSON.stringify(value), "utf8"), cipher.final(), cipher.getAuthTag()]);
    },
    open(sealed) {
      const data = Buffer.from(sealed);
      const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, NONCE), { authTagLength: TAG });
      decipher.setAuthTag(data.subarray(-TAG));
      return JSON.parse(Buffer.concat([decipher.update(data.subarray(NONCE, -TAG)), decipher.final()]).toString("utf8"));
    },
  };
}
