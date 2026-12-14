import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import type { CreateTaskInput, Doc, Task, TaskStatus, Workspace } from '@teams-ai-os/shared';
import { ActivityFeedDrawer } from './components/ActivityFeedDrawer';
import { DemoChannelHeader } from './components/DemoChannelHeader';
import { KanbanBoardPane } from './components/KanbanBoardPane';
import { PrdEditorPane } from './components/PrdEditorPane';
import { TeamsContextProvider, useTeamsContext } from './context/TeamsContextProvider';
import {
  bootstrapWorkspace,
  createTask,
  deleteTask,
  updateDoc,
  updateTask,
} from './lib/api';

const useStyles = makeStyles({
  shell: {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    overflow: 'hidden',
  },
  errorBarWrap: {
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalL),
  },
  splitContainer: {
    flex: 1,
    minHeight: 0,
    display: 'grid',
    gridTemplateColumns: 'minmax(380px, 1fr) minmax(440px, 1.15fr)',
    gap: tokens.spacingHorizontalL,
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalL),
    overflow: 'hidden',
    '@media (max-width: 1024px)': {
      gridTemplateColumns: '1fr',
      overflowY: 'auto',
    },
  },
  centerState: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: tokens.spacingVerticalM,
  },
});

function WorkspaceShell() {
  const styles = useStyles();
  const { isReady, tenantId, channelId, userDisplayName, pushActivityItem } = useTeamsContext();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [activeDoc, setActiveDoc] = useState<Doc | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!isReady) return;
    setLoading(true);
    setError(null);
    try {
      const data = await bootstrapWorkspace({
        tenantId,
        channelId,
        name: 'Channel Workspace',
      });
      setWorkspace(data.workspace);
      setActiveDoc(data.docs[0] ?? null);
      setTasks(data.tasks);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to bot-server API. Make sure Postgres and bot-server are running.',
      );
    } finally {
      setLoading(false);
    }
  }, [channelId, isReady, tenantId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleSaveDoc = useCallback(
    async (docId: string, patch: { title?: string; content?: string }) => {
      try {
        const updated = await updateDoc(docId, tenantId, patch);
        setActiveDoc(updated);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save document');
      }
    },
    [tenantId],
  );

  const handleCreateTask = useCallback(
    async (input: CreateTaskInput) => {
      const created = await createTask(input);
      setTasks((prev) => [...prev, created]);
      pushActivityItem({
        actor: userDisplayName,
        cardTitle: 'New Task Created',
        cardSubtitle: created.title,
        badgeText: created.priority,
        badgeColor: created.priority === 'URGENT' ? 'danger' : 'brand',
        facts: [
          { label: 'Status', value: created.status },
          { label: 'Priority', value: created.priority },
        ],
      });
    },
    [pushActivityItem, userDisplayName],
  );

  const handleMoveTask = useCallback(
    async (taskId: string, nextStatus: TaskStatus) => {
      const previous = tasks;
      const target = tasks.find((t) => t.id === taskId);
      if (!target) return;

      setTasks((curr) =>
        curr.map((task) => (task.id === taskId ? { ...task, status: nextStatus } : task)),
      );

      try {
        const updated = await updateTask(taskId, tenantId, { status: nextStatus });
        setTasks((curr) => curr.map((task) => (task.id === taskId ? updated : task)));
        pushActivityItem({
          actor: userDisplayName,
          cardTitle: 'Task Status Updated',
          cardSubtitle: updated.title,
          badgeText: nextStatus,
          badgeColor:
            nextStatus === 'DONE'
              ? 'success'
              : nextStatus === 'BLOCKED'
                ? 'warning'
                : 'informative',
          facts: [
            { label: 'From', value: target.status },
            { label: 'To', value: nextStatus },
          ],
        });
      } catch (err) {
        setTasks(previous);
        setError(err instanceof Error ? err.message : 'Failed to update task status');
      }
    },
    [pushActivityItem, tasks, tenantId, userDisplayName],
  );

  const handleDeleteTask = useCallback(
    async (taskId: string) => {
      const previous = tasks;
      setTasks((curr) => curr.filter((task) => task.id !== taskId));

      try {
        await deleteTask(taskId, tenantId);
      } catch (err) {
        setTasks(previous);
        setError(err instanceof Error ? err.message : 'Failed to delete task');
      }
    },
    [tasks, tenantId],
  );

  if (!isReady || loading) {
    return (
      <div className={styles.centerState}>
        <Spinner size="large" label="Loading Teams AI Workspace..." />
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      <DemoChannelHeader
        workspaceName={workspace?.name ?? 'Channel Workspace'}
        onOpenActivityFeed={() => setActivityDrawerOpen(true)}
      />

      {error && (
        <div className={styles.errorBarWrap}>
          <MessageBar intent="error">
            <MessageBarBody>
              <MessageBarTitle>Workspace Sync Error</MessageBarTitle>
              {error}
            </MessageBarBody>
            <MessageBarActions
              containerAction={
                <Button
                  appearance="transparent"
                  aria-label="Dismiss error"
                  icon={<Dismiss20Regular />}
                  onClick={() => setError(null)}
                />
              }
            >
              <Button size="small" onClick={() => void loadWorkspace()}>
                Retry
              </Button>
            </MessageBarActions>
          </MessageBar>
        </div>
      )}

      {workspace && activeDoc ? (
        <main className={styles.splitContainer}>
          <PrdEditorPane doc={activeDoc} onSaveDoc={handleSaveDoc} />
          <KanbanBoardPane
            tenantId={tenantId}
            channelId={channelId}
            workspaceId={workspace.id}
            tasks={tasks}
            onCreateTask={handleCreateTask}
            onMoveTask={handleMoveTask}
            onDeleteTask={handleDeleteTask}
          />
        </main>
      ) : (
        <div className={styles.centerState}>
          <Button appearance="primary" onClick={() => void loadWorkspace()}>
            Bootstrap Channel Workspace
          </Button>
        </div>
      )}

      <ActivityFeedDrawer
        open={activityDrawerOpen}
        onOpenChange={setActivityDrawerOpen}
      />
    </div>
  );
}

export function App() {
  return (
    <TeamsContextProvider>
      <WorkspaceShell />
    </TeamsContextProvider>
  );
}
