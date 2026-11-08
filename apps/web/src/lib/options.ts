import {
  AGENT_AVAILABILITY,
  CAMPAIGN_STATUSES,
  CONSENT_STATUSES,
  CONVERSATION_PRIORITIES,
  CONVERSATION_STATUSES,
  MEMBER_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TEMPLATE_CATEGORIES,
  TEMPLATE_STATUSES,
  WORKFLOW_EXECUTION_STATUSES,
  WORKFLOW_STATUSES,
} from '@wa-crm/shared-types';
import { titleCase } from './format';

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export function toOptions<T extends string>(values: readonly T[], labels?: Partial<Record<T, string>>): Option<T>[] {
  return values.map((value) => ({ value, label: labels?.[value] ?? titleCase(value) }));
}

export const conversationStatusOptions = toOptions(CONVERSATION_STATUSES);
export const conversationPriorityOptions = toOptions(CONVERSATION_PRIORITIES);
export const consentStatusOptions = toOptions(CONSENT_STATUSES, {
  OPTED_IN: 'Opted in',
  OPTED_OUT: 'Opted out',
  UNKNOWN: 'Unknown',
});
export const campaignStatusOptions = toOptions(CAMPAIGN_STATUSES);
export const templateStatusOptions = toOptions(TEMPLATE_STATUSES);
export const templateCategoryOptions = toOptions(TEMPLATE_CATEGORIES);
export const workflowStatusOptions = toOptions(WORKFLOW_STATUSES);
export const workflowExecutionStatusOptions = toOptions(WORKFLOW_EXECUTION_STATUSES);
export const taskStatusOptions = toOptions(TASK_STATUSES);
export const taskPriorityOptions = toOptions(TASK_PRIORITIES);
export const memberStatusOptions = toOptions(MEMBER_STATUSES);
export const agentAvailabilityOptions = toOptions(AGENT_AVAILABILITY);

export const ROLE_OPTIONS: Option[] = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'SUPERVISOR', label: 'Supervisor' },
  { value: 'AGENT', label: 'Agent' },
];

export const MEMBER_ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Admin',
  SUPERVISOR: 'Supervisor',
  AGENT: 'Agent',
};

export const DUE_OPTIONS: Option[] = [
  { value: 'all', label: 'Any time' },
  { value: 'today', label: 'Due today' },
  { value: 'week', label: 'Next 7 days' },
  { value: 'overdue', label: 'Overdue' },
];

export const ANALYTICS_RANGES: Array<{ value: number; label: string }> = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '12 months' },
];
