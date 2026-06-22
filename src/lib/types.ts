// Shared types for the Dify Workflow contract-review frontend.

export type WorkflowStatus =
  | "IDLE"
  | "CONTRACT_READY"
  | "RUNNING"
  | "AWAITING_HUMAN"
  | "COMPLETED"
  | "ENDED_REJECTED"
  | "FAILED";

// Status-badge labels (CONTEXT §5).
export const STATUS_LABEL: Record<WorkflowStatus, string> = {
  IDLE: "Not Started",
  CONTRACT_READY: "Not Started",
  RUNNING: "Review Running",
  AWAITING_HUMAN: "Waiting for Human Approval",
  COMPLETED: "Completed",
  ENDED_REJECTED: "Rejected",
  FAILED: "Failed",
};

// ----- Dify file objects -----

export interface DifyUploadedFile {
  id: string;
  name: string;
  size: number;
  extension?: string;
  mime_type?: string;
  created_at?: number;
}

export interface DifyFileInput {
  type: "document" | "image" | "audio" | "video" | "custom";
  transfer_method: "local_file" | "remote_url";
  upload_file_id?: string;
  url?: string;
}

// A file object as returned inside workflow outputs (final report etc.).
export interface DifyOutputFile {
  id?: string;
  url?: string;
  filename?: string;
  name?: string;
  extension?: string;
  mime_type?: string;
  size?: number;
}

// ----- SSE event payloads (CONTEXT §4.2) -----

export type SseEventType =
  | "workflow_started"
  | "node_started"
  | "node_finished"
  | "human_input_required"
  | "workflow_finished"
  | "error"
  | "ping"
  | string;

export interface SseEvent {
  event: SseEventType;
  task_id?: string;
  workflow_run_id?: string;
  data?: Record<string, unknown>;
  // Some Dify builds flatten fields onto the top level; tolerate both.
  [key: string]: unknown;
}

// ----- Human Input Form (CONTEXT §4.4) -----

export interface FormInputField {
  type: "paragraph" | "text_input" | string;
  output_variable_name: string;
  label?: string;
  required?: boolean;
  default?: { type: "constant" | "variable"; value?: string; selector?: string[] };
}

export interface FormUserAction {
  id: string;
  title: string;
  button_style?: "default" | "primary" | "warning" | string;
}

export interface HumanInputForm {
  form_content: string;
  inputs: FormInputField[];
  resolved_default_values?: Record<string, string>;
  user_actions: FormUserAction[];
  expiration_time?: number;
}

// ----- Captured node output for the content viewer -----

export interface NodeOutput {
  nodeId: string;
  title: string;
  nodeType: string;
  text: string;
}

export interface LogEntry {
  time: string;
  message: string;
}

export interface ContractItem {
  id: string;
  fileName: string;
  uploadFileId: string;
  file: File;
  status: "Pending Review" | "Under Review" | "Completed";
  uploadedAt: number;
}
