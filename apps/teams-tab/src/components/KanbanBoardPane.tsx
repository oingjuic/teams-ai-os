import { useState, type DragEvent } from 'react';
import {
  Badge,
  Body1Strong,
  Button,
  Caption1,
  Card,
  CardFooter,
  CardHeader,
  Select,
  Subtitle2,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { Add20Regular, Delete16Regular, TaskListSquareLtr20Regular } from '@fluentui/react-icons';
import type { CreateTaskInput, Task, TaskPriority, TaskStatus } from '@teams-ai-os/shared';
import { NewTaskDialog } from './NewTaskDialog';

interface KanbanBoardPaneProps {
  tenantId: string;
  channelId: string;
  workspaceId: string;
  tasks: Task[];
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
  onMoveTask: (taskId: string, nextStatus: TaskStatus) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
}

const COLUMNS: Array<{
  status: TaskStatus;
  label: string;
  badgeColor: 'informative' | 'brand' | 'warning' | 'success';
}> = [
  { status: 'TODO', label: 'To Do', badgeColor: 'informative' },
  { status: 'IN_PROGRESS', label: 'In Progress', badgeColor: 'brand' },
  { status: 'BLOCKED', label: 'Blocked', badgeColor: 'warning' },
  { status: 'DONE', label: 'Done', badgeColor: 'success' },
];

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
  pane: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: '520px',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  titleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
  columnsGrid: {
    flex: 1,
    display: 'grid',
    gridTemplateColumns: 'repeat(4, minmax(200px, 1fr))',
    gap: tokens.spacingHorizontalM,
    overflowX: 'auto',
    overflowY: 'hidden',
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
  },
  column: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalS),
    transitionProperty: 'border-color, background-color',
    transitionDuration: tokens.durationFast,
  },
  columnDragOver: {
    border: `1px dashed ${tokens.colorBrandStroke1}`,
    backgroundColor: tokens.colorNeutralBackground2Hover,
  },
  columnHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: tokens.spacingVerticalS,
    ...shorthands.padding('0', tokens.spacingHorizontalXXS),
  },
  cardsList: {
    flex: 1,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  taskCard: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    cursor: 'grab',
  },
  taskDescription: {
    color: tokens.colorNeutralForeground2,
    display: '-webkit-box',
    WebkitLineClamp: 3,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  cardFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalXS,
  },
  statusSelect: {
    minWidth: '124px',
  },
  emptyHint: {
    color: tokens.colorNeutralForeground4,
    textAlign: 'center',
    ...shorthands.padding(tokens.spacingVerticalL, tokens.spacingHorizontalS),
  },
});

export function KanbanBoardPane({
  tenantId,
  channelId,
  workspaceId,
  tasks,
  onCreateTask,
  onMoveTask,
  onDeleteTask,
}: KanbanBoardPaneProps) {
  const styles = useStyles();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);

  const handleDragStart = (e: DragEvent<HTMLDivElement>, taskId: string) => {
    setDraggedTaskId(taskId);
    e.dataTransfer.setData('text/plain', taskId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>, status: TaskStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStatus !== status) {
      setDragOverStatus(status);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>, targetStatus: TaskStatus) => {
    e.preventDefault();
    const droppedId = e.dataTransfer.getData('text/plain') || draggedTaskId;
    setDragOverStatus(null);
    setDraggedTaskId(null);

    if (!droppedId) return;
    const task = tasks.find((t) => t.id === droppedId);
    if (task && task.status !== targetStatus) {
      void onMoveTask(task.id, targetStatus);
    }
  };

  return (
    <section className={styles.pane} aria-label="Kanban Task Board">
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <TaskListSquareLtr20Regular />
          <Subtitle2>Execution Board</Subtitle2>
          <Badge appearance="outline">{tasks.length} tasks</Badge>
        </div>

        <Button
          appearance="primary"
          icon={<Add20Regular />}
          onClick={() => setDialogOpen(true)}
        >
          New Task
        </Button>
      </div>

      <div className={styles.columnsGrid}>
        {COLUMNS.map((col) => {
          const columnTasks = tasks.filter((task) => task.status === col.status);
          const isDropTarget = dragOverStatus === col.status;

          return (
            <div
              key={col.status}
              className={mergeClasses(styles.column, isDropTarget && styles.columnDragOver)}
              onDragOver={(e) => handleDragOver(e, col.status)}
              onDragLeave={() => {
                if (dragOverStatus === col.status) setDragOverStatus(null);
              }}
              onDrop={(e) => handleDrop(e, col.status)}
            >
              <div className={styles.columnHeader}>
                <Body1Strong>{col.label}</Body1Strong>
                <Badge appearance="tint" color={col.badgeColor} shape="circular">
                  {columnTasks.length}
                </Badge>
              </div>

              <div className={styles.cardsList}>
                {columnTasks.length === 0 ? (
                  <Caption1 className={styles.emptyHint}>Drop a task here</Caption1>
                ) : (
                  columnTasks.map((task) => (
                    <Card
                      key={task.id}
                      className={styles.taskCard}
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onDragEnd={() => {
                        setDraggedTaskId(null);
                        setDragOverStatus(null);
                      }}
                    >
                      <CardHeader
                        header={<Body1Strong>{task.title}</Body1Strong>}
                        action={
                          <Badge appearance="tint" color={PRIORITY_COLOR[task.priority]}>
                            {task.priority}
                          </Badge>
                        }
                      />

                      {task.description && (
                        <Caption1 className={styles.taskDescription}>
                          {task.description}
                        </Caption1>
                      )}

                      <CardFooter className={styles.cardFooter}>
                        <Select
                          size="small"
                          aria-label={`Change status for ${task.title}`}
                          className={styles.statusSelect}
                          value={task.status}
                          onChange={(_e, data) => {
                            const nextStatus = data.value as TaskStatus;
                            if (nextStatus !== task.status) {
                              void onMoveTask(task.id, nextStatus);
                            }
                          }}
                        >
                          <option value="TODO">To Do</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="BLOCKED">Blocked</option>
                          <option value="DONE">Done</option>
                        </Select>

                        <Button
                          size="small"
                          appearance="subtle"
                          aria-label={`Delete ${task.title}`}
                          icon={<Delete16Regular />}
                          onClick={() => void onDeleteTask(task.id)}
                        />
                      </CardFooter>
                    </Card>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      <NewTaskDialog
        open={dialogOpen}
        tenantId={tenantId}
        channelId={channelId}
        workspaceId={workspaceId}
        onClose={() => setDialogOpen(false)}
        onCreateTask={onCreateTask}
      />
    </section>
  );
}
