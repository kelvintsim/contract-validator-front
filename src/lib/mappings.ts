// Start-node select mappings (CONTEXT §3.1).
//
// English label shown in the UI -> value sent to the API. The values must match the
// option strings in the *deployed* workflow's Start node. The current deployed
// values are Chinese; if the workflow is redeployed with English values, flip
// USE_ENGLISH_VALUES to true (or edit the maps) — this is the single source of truth.

// The deployed Dify Cloud workflow's Start-node selects use ENGLISH option
// values (verified via GET /parameters → user_input_form). The label text below
// must match those option strings EXACTLY. If a future redeploy switches back to
// Chinese values, set this to false.
export const USE_ENGLISH_VALUES = true;

interface Option {
  label: string;
  zh: string;
}

function value(opt: Option): string {
  return USE_ENGLISH_VALUES ? opt.label : opt.zh;
}

const REVIEW_MODULE_OPTS: Option[] = [
  { label: "Financial Terms", zh: "财务条款" },
  { label: "Intellectual Property", zh: "知识产权" },
  { label: "Technical Terms", zh: "技术条款" },
  { label: "Confidentiality Clause", zh: "保密条款" },
  { label: "Liability for Breach of Contract", zh: "违约责任" },
  { label: "Dispute Resolution", zh: "争议解决" },
];

const REVIEW_PERSPECTIVE_OPTS: Option[] = [
  { label: "Party A", zh: "甲方" },
  { label: "Party B", zh: "乙方" },
];

const REVIEWER_ROLE_OPTS: Option[] = [
  { label: "Finance", zh: "财务" },
  { label: "Legal", zh: "法务" },
  { label: "Project Manager", zh: "项目经理" },
  { label: "Technical Director", zh: "技术总监" },
  { label: "Compliance Officer", zh: "合规专员" },
];

export interface SelectOption {
  label: string;
  value: string;
}

function toSelect(opts: Option[]): SelectOption[] {
  return opts.map((o) => ({ label: o.label, value: value(o) }));
}

export const REVIEW_MODULE = toSelect(REVIEW_MODULE_OPTS);
export const REVIEW_PERSPECTIVE = toSelect(REVIEW_PERSPECTIVE_OPTS);
export const REVIEWER_ROLE = toSelect(REVIEWER_ROLE_OPTS);

// English labels for the known HITL action ids (CONTEXT §4.4 note). Unknown ids
// fall back to the title returned by the API.
export const ACTION_LABELS: Record<string, string> = {
  accept: "Approve",
  reject: "Reject",
  Approval: "Approve",
  Rejection: "Reject",
  confirm_review: "Confirm",
  cancel_review: "Cancel",
};

// Whether an action id represents a positive (continue) vs negative (end) outcome.
const REJECT_ACTIONS = new Set(["reject", "Rejection", "cancel_review"]);
export function isRejectAction(actionId: string): boolean {
  return REJECT_ACTIONS.has(actionId);
}
