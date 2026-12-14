import type { Workspace, Task, Doc } from '@teams-ai-os/shared';

export { App } from './App';
export { TeamsContextProvider, useTeamsContext } from './context/TeamsContextProvider';

export type TeamsTabWorkspaceState = {
  workspace: Workspace;
  tasks: Task[];
  docs: Doc[];
};
