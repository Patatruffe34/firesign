import type { DocStatus } from "@shared/types";
import { STATUS } from "../lib/status";

export function StatusPill({ status }: { status: DocStatus }) {
  return <span className={`inline-flex h-5 items-center whitespace-nowrap rounded px-1.5 text-xs ${STATUS[status].cls}`}>{STATUS[status].label}</span>;
}
