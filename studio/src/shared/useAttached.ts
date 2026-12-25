import { useRef, useState } from "react";
import { sendFile } from "./agent";

const MOST = 5;
const MAX_BYTES = 25_000_000;
/** What the agent can take. The same list as in agent/src/attached.ts. */
export const KINDS = ".jpg,.jpeg,.png,.webp,.tif,.tiff,.bmp,.gif,.pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.csv,.txt,.md";

export type Attachment = { id: string; name: string; /** Where it is in the work folder. Null while it is on its way. */ path: string | null };
export type Attached = { files: readonly Attachment[]; isSending: boolean; add: (files: Iterable<File>) => void; drop: (id: string) => void; clear: () => void };

/** Files that go along with the next message. */
export function useAttached(onProblem: (problem: string) => void): Attached {
  const [files, setFiles] = useState<readonly Attachment[]>([]);
  const count = useRef(0);
  count.current = files.length;

  async function send(file: File) {
    const id = crypto.randomUUID();
    setFiles((old) => [...old, { id, name: file.name, path: null }]);
    try {
      const path = await sendFile(file);
      setFiles((old) => old.map((item) => (item.id === id ? { ...item, path } : item)));
    } catch (cause) {
      setFiles((old) => old.filter((item) => item.id !== id));
      onProblem((cause as Error).message);
    }
  }

  return {
    files, isSending: files.some(({ path }) => path === null),
    add(added) {
      const list = [...added];
      const fitting = list.filter(({ size }) => size <= MAX_BYTES).slice(0, MOST - count.current);
      if (list.some(({ size }) => size > MAX_BYTES)) onProblem("Files can be up to 25 MB.");
      else if (fitting.length < list.length) onProblem(`Up to ${MOST} files fit in one message.`);
      fitting.forEach((file) => void send(file));
    },
    drop: (id) => setFiles((old) => old.filter((item) => item.id !== id)),
    clear: () => setFiles([]),
  };
}
