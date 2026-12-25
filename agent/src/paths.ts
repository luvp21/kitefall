import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const HOME = join(homedir(), ".kitefall");
/** Python with the document and video tools, made by sandbox/setup.sh. */
export const TOOLBOX = join(HOME, "toolbox");
export const OWN_SKILLS = join(HOME, "skills");
export const BUILT_IN_SKILLS = fileURLToPath(new URL("../skills", import.meta.url));
export const SANDBOX_USER = fileURLToPath(new URL("../sandbox/passwd", import.meta.url));
