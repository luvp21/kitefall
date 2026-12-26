import { Download, FileText, FolderOpen } from "lucide-react";
import { lastPart } from "../shared/Downloads";
import { fileAddress } from "../shared/agent";
import type { Task } from "../shared/types";
import type { Act } from "./App";

/** What a job made: to download, or to see in the folder it is in. */
export function Files({ task, act, say }: { task: Task; act: Act; say: (text: string) => void }) {
  const files = task.result?.files ?? [];
  const show = async (file: string) => { if (!(await act("/api/show-file", { id: task.id, file }))) say(`${file} isn’t in the work folder any more.`); };
  return (
    <ul className="files">
      {files.map((file) => (
        <li key={file}>
          <FileText size={16} strokeWidth={1.5} aria-hidden="true" /><span>{lastPart(file)}</span>
          <a className="btn" href={fileAddress(task.id, file)} download aria-label={`Download ${lastPart(file)}`}><Download size={16} strokeWidth={1.75} aria-hidden="true" />Download</a>
          <button className="round" type="button" onClick={() => void show(file)} aria-label={`Show ${lastPart(file)} in its folder`} title="Show in its folder"><FolderOpen size={16} strokeWidth={1.75} /></button>
        </li>
      ))}
    </ul>
  );
}
