import { Download } from "lucide-react";
import { fileAddress } from "./agent";
import type { Task } from "./types";

const NAMED = 2;
export const lastPart = (file: string) => file.split("/").at(-1) ?? file;

/** What a job made, one press away. With more than a few files, the rest are in the job itself. */
export function Downloads({ task }: { task: Task }) {
  const files = task.result?.files ?? [];
  if (files.length === 0) return null;
  return (
    <div className="downloads">
      {files.slice(0, NAMED).map((file) => <a className="btn" key={file} href={fileAddress(task.id, file)} download title={`Download ${lastPart(file)}`}><Download size={16} strokeWidth={1.75} aria-hidden="true" /><span>{files.length === 1 ? "Download" : lastPart(file)}</span></a>)}
      {files.length > NAMED && <span className="muted">and {files.length - NAMED} more</span>}
    </div>
  );
}
