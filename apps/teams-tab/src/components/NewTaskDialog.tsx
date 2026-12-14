import { useState, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  CreateTaskSchema,
  type CreateTaskInput,
  type TaskPriority,
  type TaskStatus,
} from '@teams-ai-os/shared';

interface NewTaskDialogProps {
  open: boolean;
  tenantId: string;
  channelId: string;
  workspaceId: string;
  onClose: () => void;
  onCreateTask: (input: CreateTaskInput) => Promise<void>;
}

const useStyles = makeStyles({
  formGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: tokens.spacingHorizontalM,
  },
});

export function NewTaskDialog({
  open,
  tenantId,
  channelId,
  workspaceId,
  onClose,
  onCreateTask,
}: NewTaskDialogProps) {
  const styles = useStyles();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('TODO');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setStatus('TODO');
    setPriority('MEDIUM');
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = CreateTaskSchema.safeParse({
      tenantId,
      channelId,
      workspaceId,
      title,
      description: description.trim() ? description.trim() : null,
      status,
      priority,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please enter a valid task title.');
      return;
    }

    setSubmitting(true);
    try {
      await onCreateTask(parsed.data);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(_e, data) => {
        if (!data.open) {
          resetForm();
          onClose();
        }
      }}
    >
      <DialogSurface>
        <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogBody>
            <DialogTitle>Create Channel Task</DialogTitle>
            <DialogContent className={styles.formGrid}>
              <Field
                label="Task title"
                required
                validationState={error ? 'error' : 'none'}
                validationMessage={error ?? undefined}
              >
                <Input
                  value={title}
                  onChange={(_e, data) => setTitle(data.value)}
                  placeholder="e.g., Implement Adaptive Card submit handler"
                  autoFocus
                />
              </Field>

              <Field label="Description">
                <Textarea
                  value={description}
                  onChange={(_e, data) => setDescription(data.value)}
                  placeholder="Optional implementation details or acceptance criteria"
                  rows={3}
                />
              </Field>

              <div className={styles.row}>
                <Field label="Status">
                  <Select
                    value={status}
                    onChange={(_e, data) => setStatus(data.value as TaskStatus)}
                  >
                    <option value="TODO">TODO</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="BLOCKED">BLOCKED</option>
                    <option value="DONE">DONE</option>
                  </Select>
                </Field>

                <Field label="Priority">
                  <Select
                    value={priority}
                    onChange={(_e, data) => setPriority(data.value as TaskPriority)}
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </Select>
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                type="button"
                onClick={() => {
                  resetForm();
                  onClose();
                }}
              >
                Cancel
              </Button>
              <Button appearance="primary" type="submit" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create Task'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
