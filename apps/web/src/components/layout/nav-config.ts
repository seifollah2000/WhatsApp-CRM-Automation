import {
  ChartNoAxesCombined,
  CheckSquare,
  FileText,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Send,
  Settings2,
  Users,
  UserRoundCog,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { Permission } from '@wa-crm/shared-types';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  permissions?: Permission[];
  anyOf?: boolean;
  badgeKey?: 'inbox' | 'tasks';
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permissions: ['analytics:read'] },
      { label: 'Inbox', href: '/inbox', icon: MessageSquare, permissions: ['inbox:read'], badgeKey: 'inbox' },
      { label: 'Contacts', href: '/contacts', icon: Users, permissions: ['contacts:read'] },
      { label: 'WhatsApp', href: '/whatsapp', icon: MessageCircle, permissions: ['whatsapp:read'] },
      { label: 'Tasks', href: '/tasks', icon: CheckSquare, permissions: ['tasks:read'], badgeKey: 'tasks' },
    ],
  },
  {
    label: 'Growth',
    items: [
      { label: 'Campaigns', href: '/campaigns', icon: Send, permissions: ['campaigns:read'] },
      { label: 'Templates', href: '/templates', icon: FileText, permissions: ['templates:read'] },
      { label: 'Automation', href: '/automation', icon: Workflow, permissions: ['automation:read'] },
    ],
  },
  {
    label: 'Studio',
    items: [
      { label: 'Analytics', href: '/analytics', icon: ChartNoAxesCombined, permissions: ['analytics:read'] },
      { label: 'Team', href: '/team', icon: UserRoundCog, permissions: ['team:read'] },
      { label: 'Settings', href: '/settings', icon: Settings2 },
    ],
  },
];

export const QUICK_LINKS = NAV_GROUPS.flatMap((group) => group.items);
