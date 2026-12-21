import { useCallback, useEffect, useRef, useState } from 'react';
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
import type {
  AdaptiveCardAction,
  AgentRun,
  CreateTaskInput,
  Doc,
  Task,
  TaskStatus,
  Workspace,
} from '@teams-ai-os/shared';
import { ActivityFeedDrawer } from './components/ActivityFeedDrawer';
import { DemoChannelHeader } from './components/DemoChannelHeader';
import { KanbanBoardPane } from './components/KanbanBoardPane';
import { PrdEditorPane } from './components/PrdEditorPane';
import { TeamsContextProvider, useTeamsContext } from './context/TeamsContextProvider';
import {
  approveAgentRun,
  bootstrapWorkspace,
  breakdownPrd,
  createTask,
  deleteTask,
  fetchTasks,
  listAgentRuns,
  simulateIntake,
  triggerStandup,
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
  const { isReady, tenantId, channelId, userDisplayName } = useTeamsContext();
  const pollTimersRef = useRef<number[]>([]);

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [activeDoc, setActiveDoc] = useState<Doc | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [isBreakingDown, setIsBreakingDown] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activityDrawerOpen, setActivityDrawerOpen] = useState(false);

  const loadAgentRuns = useCallback(
    async (workspaceId?: string) => {
      if (!isReady) return;
      setRunsLoading(true);
      setRunsError(null);
      try {
        const runs = await listAgentRuns({
          tenantId,
          channelId,
          workspaceId,
        });
        setAgentRuns(runs);
      } catch (err) {
        setRunsError(err instanceof Error ? err.message : 'Failed to load Agent Runs');
      } finally {
        setRunsLoading(false);
      }
    },
    [channelId, isReady, tenantId],
  );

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
      void loadAgentRuns(data.workspace.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to bot-server API. Make sure Postgres and bot-server are running.',
      );
    } finally {
      setLoading(false);
    }
  }, [channelId, isReady, loadAgentRuns, tenantId]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    return () => {
      for (const timerId of pollTimersRef.current) {
        window.clearTimeout(timerId);
      }
      pollTimersRef.current = [];
    };
  }, []);

  const scheduleRunsRefresh = useCallback(
    (workspaceId?: string) => {
      for (const delayMs of [1200, 3500, 7000]) {
        const timerId = window.setTimeout(() => {
          void loadAgentRuns(workspaceId);
        }, delayMs);
        pollTimersRef.current.push(timerId);
      }
    },
    [loadAgentRuns],
  );

  const handleSaveDoc = useCallback(
    async (docId: string, patch: { title?: string; content?: string }) => {
      try {
        const updated = await updateDoc(docId, tenantId, patch);
        setActiveDoc(updated);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save document';
        setError(message);
        throw err instanceof Error ? err : new Error(message);
      }
    },
    [tenantId],
  );

  const handleBreakDownPrd = useCallback(
    async (docId: string) => {
      if (!workspace) {
        throw new Error('Workspace is not ready yet.');
      }
      setIsBreakingDown(true);
      try {
        const result = await breakdownPrd({
          tenantId,
          channelId,
          workspaceId: workspace.id,
          docId,
        });
        setAgentRuns((prev) => [
          result.agentRun,
          ...prev.filter((run) => run.id !== result.agentRun.id),
        ]);
        setActivityDrawerOpen(true);
        return {
          proposalCount: result.proposals.length,
          similarCount: result.similarTasks.length,
        };
      } catch (err) {
        void loadAgentRuns(workspace.id);
        throw err;
      } finally {
        setIsBreakingDown(false);
      }
    },
    [channelId, loadAgentRuns, tenantId, workspace],
  );

  const handleAgentAction = useCallback(
    async (action: AdaptiveCardAction) => {
      const result = await approveAgentRun(action);
      setAgentRuns((prev) =>
        prev.map((run) => (run.id === result.agentRun.id ? result.agentRun : run)),
      );

      if (action.action === 'APPROVE_ALL') {
        const refreshedTasks = await fetchTasks({
          tenantId,
          channelId,
          workspaceId: workspace?.id,
        });
        setTasks(refreshedTasks);
      }
    },
    [channelId, tenantId, workspace?.id],
  );

  const handleSimulateIntake = useCallback(
    async (messageText: string) => {
      if (!workspace) {
        throw new Error('Workspace is not ready yet.');
      }
      const result = await simulateIntake({
        tenantId,
        channelId,
        workspaceId: workspace.id,
        messageId: `sim-${crypto.randomUUID()}`,
        senderName: userDisplayName,
        text: messageText,
      });
      if (result.queued) {
        scheduleRunsRefresh(workspace.id);
      }
      return { queued: result.queued, duplicate: result.duplicate };
    },
    [channelId, scheduleRunsRefresh, tenantId, userDisplayName, workspace],
  );

  const handleTriggerStandup = useCallback(async () => {
    if (!workspace) {
      throw new Error('Workspace is not ready yet.');
    }
    const result = await triggerStandup({
      tenantId,
      channelId,
      workspaceId: workspace.id,
    });
    if (result.queued) {
      scheduleRunsRefresh(workspace.id);
    }
    return { queued: result.queued };
  }, [channelId, scheduleRunsRefresh, tenantId, workspace]);

  const handleCreateTask = useCallback(async (input: CreateTaskInput) => {
    const created = await createTask(input);
    setTasks((prev) => [...prev, created]);
  }, []);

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
      } catch (err) {
        setTasks(previous);
        setError(err instanceof Error ? err.message : 'Failed to update task status');
      }
    },
    [tasks, tenantId],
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

  const pendingRunCount = agentRuns.filter((run) => run.status === 'PENDING_APPROVAL').length;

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
        agentRunCount={agentRuns.length}
        pendingRunCount={pendingRunCount}
        onOpenActivityFeed={() => {
          setActivityDrawerOpen(true);
          void loadAgentRuns(workspace?.id);
        }}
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
          <PrdEditorPane
            doc={activeDoc}
            isBreakingDown={isBreakingDown}
            onSaveDoc={handleSaveDoc}
            onBreakDownPrd={handleBreakDownPrd}
          />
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
        runs={agentRuns}
        loading={runsLoading}
        error={runsError}
        onOpenChange={setActivityDrawerOpen}
        onRefresh={() => loadAgentRuns(workspace?.id)}
        onAction={handleAgentAction}
        onSimulateIntake={handleSimulateIntake}
        onTriggerStandup={handleTriggerStandup}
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
