import { useState } from 'react';
import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Card,
  CardFooter,
  CardHeader,
  Divider,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  OverlayDrawer,
  Spinner,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowSync20Regular,
  Bot24Regular,
  CheckmarkCircle20Regular,
  Dismiss24Regular,
  DismissCircle20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import {
  PrdBreakdownPayloadSchema,
  type AdaptiveCardAction,
  type AdaptiveCardActionType,
  type AgentRun,
  type AgentRunStatus,
  type TaskPriority,
} from '@teams-ai-os/shared';
import { useTeamsContext } from '../context/TeamsContextProvider';

interface ActivityFeedDrawerProps {
  open: boolean;
  runs: AgentRun[];
  loading: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onAction: (action: AdaptiveCardAction) => Promise<void>;
}

const STATUS_BADGE: Record<
  AgentRunStatus,
  { label: string; color: 'warning' | 'success' | 'subtle' | 'danger' }
> = {
  PENDING_APPROVAL: { label: 'Pending Approval', color: 'warning' },
  APPROVED: { label: 'Approved', color: 'success' },
  REJECTED: { label: 'Rejected', color: 'subtle' },
  FAILED: { label: 'Failed', color: 'danger' },
};

const PRIORITY_COLOR: Record<
  TaskPriority,
  'subtle' | 'informative' | 'warning' | 'danger'
> = {
  LOW: 'subtle',
  MEDIUM: 'informative',
  HIGH: 'warning',
  URGENT: 'danger',
};

const useStyles = makeStyles({
  body: {
    display: 'flex',
    flexDirection: 'column',
    flex: '1 1 auto',
    minHeight: 0,
    maxHeight: 'calc(100vh - 96px)',
    overflowY: 'auto',
    gap: tokens.spacingVerticalM,
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
  },
  statusBadge: {
    whiteSpace: 'nowrap',
    flexShrink: 0,
  },
  headerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
  },
  card: {
    flexShrink: 0,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    gap: tokens.spacingVerticalS,
  },
  factGrid: {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalS),
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusMedium,
  },
  factLabel: {
    color: tokens.colorNeutralForeground3,
  },
  warningBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalS),
    backgroundColor: tokens.colorPaletteYellowBackground1,
    border: `1px solid ${tokens.colorPaletteYellowBorder1}`,
    borderRadius: tokens.borderRadiusMedium,
    color: tokens.colorNeutralForeground1,
  },
  warningHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorPaletteYellowForeground2,
  },
  proposalsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  proposalItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXXS,
    ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalS),
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
  },
  proposalHeader: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
  },
  subtleText: {
    color: tokens.colorNeutralForeground2,
  },
  actionsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    gap: tokens.spacingVerticalS,
    ...shorthands.padding(tokens.spacingVerticalXXL, tokens.spacingHorizontalL),
    color: tokens.colorNeutralForeground2,
  },
});

export function ActivityFeedDrawer({
  open,
  runs,
  loading,
  error,
  onOpenChange,
  onRefresh,
  onAction,
}: ActivityFeedDrawerProps) {
  const styles = useStyles();
  const { channelName } = useTeamsContext();
  const [busyRunId, setBusyRunId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});

  const handleAction = async (run: AgentRun, action: AdaptiveCardActionType) => {
    setBusyRunId(run.id);
    setActionErrors((prev) => {
      const next = { ...prev };
      delete next[run.id];
      return next;
    });

    try {
      await onAction({
        agentRunId: run.id,
        tenantId: run.tenantId,
        channelId: run.channelId,
        action,
      });
    } catch (err) {
      setActionErrors((prev) => ({
        ...prev,
        [run.id]: err instanceof Error ? err.message : 'Failed to process Adaptive Card action',
      }));
    } finally {
      setBusyRunId(null);
    }
  };

  return (
    <OverlayDrawer
      position="end"
      size="medium"
      open={open}
      onOpenChange={(_e, data) => onOpenChange(data.open)}
    >
      <DrawerHeader>
        <DrawerHeaderTitle
          action={
            <div className={styles.headerActions}>
              <Button
                appearance="subtle"
                aria-label="Refresh agent runs"
                icon={<ArrowSync20Regular />}
                disabled={loading}
                onClick={() => void onRefresh()}
              />
              <Button
                appearance="subtle"
                aria-label="Close agent runs drawer"
                icon={<Dismiss24Regular />}
                onClick={() => onOpenChange(false)}
              />
            </div>
          }
        >
          Adaptive Card Agent Runs
        </DrawerHeaderTitle>
        <Caption1>Tenant-scoped runs · #{channelName}</Caption1>
      </DrawerHeader>

      <DrawerBody className={styles.body}>
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>
              <MessageBarTitle>Unable to load Agent Runs</MessageBarTitle>
              {error}
            </MessageBarBody>
          </MessageBar>
        )}

        {loading && runs.length === 0 ? (
          <div className={styles.emptyState}>
            <Spinner label="Loading Agent Runs from PostgreSQL..." />
          </div>
        ) : runs.length === 0 ? (
          <div className={styles.emptyState}>
            <Bot24Regular />
            <Body1Strong>No AI Agent Runs yet</Body1Strong>
            <Caption1>
              Click &ldquo;Break Down PRD into Tasks&rdquo; in the editor to generate an Adaptive
              Card proposal here.
            </Caption1>
          </div>
        ) : (
          runs.map((run) => {
            const statusMeta = STATUS_BADGE[run.status];
            const parsedPayload = PrdBreakdownPayloadSchema.safeParse(run.proposedPayload);
            const proposals = parsedPayload.success ? parsedPayload.data.proposals : [];
            const similarTasks = parsedPayload.success ? parsedPayload.data.similarTasks : [];
            const docTitle = parsedPayload.success ? parsedPayload.data.docTitle : 'Channel PRD';
            const totalHours =
              Math.round(proposals.reduce((sum, p) => sum + p.estimatedHours, 0) * 10) / 10;
            const isBusy = busyRunId === run.id;
            const runError = actionErrors[run.id];
            const createdLabel = new Date(run.createdAt).toLocaleString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <Card key={run.id} className={styles.card}>
                <CardHeader
                  image={<Bot24Regular />}
                  header={<Body1Strong>{docTitle}</Body1Strong>}
                  description={
                    <Caption1>
                      {run.type} · {createdLabel}
                    </Caption1>
                  }
                  action={
                    <Badge
                      appearance="tint"
                      color={statusMeta.color}
                      className={styles.statusBadge}
                    >
                      {statusMeta.label}
                    </Badge>
                  }
                />

                <div className={styles.factGrid}>
                  <Caption1 className={styles.factLabel}>Run ID</Caption1>
                  <Caption1>{run.id.slice(0, 8)}…</Caption1>
                  <Caption1 className={styles.factLabel}>Proposed Tasks</Caption1>
                  <Caption1>{proposals.length}</Caption1>
                  <Caption1 className={styles.factLabel}>Total Estimate</Caption1>
                  <Caption1>{totalHours}h</Caption1>
                </div>

                {run.status === 'FAILED' && run.errorMessage && (
                  <MessageBar intent="error">
                    <MessageBarBody>{run.errorMessage}</MessageBarBody>
                  </MessageBar>
                )}

                {similarTasks.length > 0 && (
                  <div className={styles.warningBox}>
                    <div className={styles.warningHeader}>
                      <Warning20Regular />
                      <Body1Strong>Potential Duplicate Tasks (pgvector)</Body1Strong>
                    </div>
                    {similarTasks.map((match) => (
                      <Caption1 key={match.id}>
                        {match.title} — {match.status} · {match.priority} (
                        {Math.round(match.similarity * 100)}% match)
                      </Caption1>
                    ))}
                  </div>
                )}

                {proposals.length > 0 && (
                  <>
                    <Divider />
                    <div className={styles.proposalsList}>
                      {proposals.map((proposal, index) => (
                        <div key={`${run.id}-${index}`} className={styles.proposalItem}>
                          <div className={styles.proposalHeader}>
                            <Body1Strong>
                              {index + 1}. {proposal.title}
                            </Body1Strong>
                            <Badge appearance="tint" color={PRIORITY_COLOR[proposal.priority]}>
                              {proposal.priority}
                            </Badge>
                          </div>
                          <Body1>{proposal.description}</Body1>
                          <Caption1 className={styles.subtleText}>
                            Estimate: {proposal.estimatedHours}h · {proposal.rationale}
                          </Caption1>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {runError && (
                  <MessageBar intent="error">
                    <MessageBarBody>{runError}</MessageBarBody>
                  </MessageBar>
                )}

                {run.status === 'PENDING_APPROVAL' && (
                  <CardFooter className={styles.actionsRow}>
                    <Button
                      appearance="primary"
                      disabled={isBusy}
                      icon={isBusy ? <Spinner size="tiny" /> : <CheckmarkCircle20Regular />}
                      onClick={() => void handleAction(run, 'APPROVE_ALL')}
                    >
                      Approve All ({proposals.length})
                    </Button>
                    <Button
                      appearance="secondary"
                      disabled={isBusy}
                      icon={<DismissCircle20Regular />}
                      onClick={() => void handleAction(run, 'REJECT')}
                    >
                      Reject
                    </Button>
                  </CardFooter>
                )}
              </Card>
            );
          })
        )}
      </DrawerBody>
    </OverlayDrawer>
  );
}
