import type { Workspace, Task, Doc } from '@teams-ai-os/shared';

export type TeamsTabWorkspaceState = {
  workspace: Workspace;
  tasks: Task[];
  docs: Doc[];
};
