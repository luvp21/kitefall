import { FolderOpen } from "lucide-react";
import type { Task } from "../shared/types";
import type { Act } from "./App";

/** What a job made. A press opens the folder it is in. */
export function Files({ task, act, say }: { task: Task; act: Act; say: (text: string) => void }) {
  const files = task.result?.files ?? [];
  const show = async (file: string) => { if (!(await act("/api/show-file", { id: task.id, file }))) say(`${file} isn’t in the work folder any more.`); };
  return <ul className="files">{files.map((file) => <li key={file}><button type="button" onClick={() => void show(file)}><FolderOpen size={16} strokeWidth={1.5} aria-hidden="true" /><span>{file}</span></button></li>)}</ul>;
}
