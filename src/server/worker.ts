import { parentPort, workerData } from "node:worker_threads";
import { analyze } from "./analysis.js";
import { buildPreview } from "./preview.js";
import type { DatasetInfo, Run, Step } from "../shared/model.js";

export type Request =
  | { type: "analysis"; dataset: DatasetInfo }
  | { type: "preview"; dataset: DatasetInfo; target: string };
export type WorkerMessage =
  | { type: "stage"; step: Step }
  | { type: "result"; result: Run }
  | { type: "ready" }
  | { type: "error"; message: string };

const request = workerData as Request;
const send = (message: WorkerMessage) => parentPort?.postMessage(message);
try {
  if (request.type === "analysis") {
    const result = await analyze(request.dataset, step => send({ type: "stage", step }));
    send({ type: "result", result });
  } else {
    await buildPreview(request.dataset, request.target);
    send({ type: "ready" });
  }
} catch (error) {
  send({ type: "error", message: error instanceof Error ? error.message : String(error) });
}
