import {
  Badge,
  Body1Strong,
  Button,
  Caption1,
  Dropdown,
  Option,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import {
  Alert20Regular,
  Channel20Regular,
  Color20Regular,
  PeopleTeam20Regular,
} from '@fluentui/react-icons';
import { useTeamsContext } from '../context/TeamsContextProvider';
import type { TeamsThemeMode } from '../types/workspace';

interface DemoChannelHeaderProps {
  workspaceName: string;
  agentRunCount: number;
  pendingRunCount: number;
  onOpenActivityFeed: () => void;
}

const THEME_LABELS: Record<TeamsThemeMode, string> = {
  light: 'Teams Light',
  dark: 'Teams Dark',
  contrast: 'High Contrast',
};

const useStyles = makeStyles({
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalL),
  },
  leftGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
    flexWrap: 'wrap',
  },
  teamBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorBrandForeground1,
  },
  channelMeta: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    color: tokens.colorNeutralForeground2,
  },
  rightGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  themePicker: {
    minWidth: '150px',
  },
});

export function DemoChannelHeader({
  workspaceName,
  agentRunCount,
  pendingRunCount,
  onOpenActivityFeed,
}: DemoChannelHeaderProps) {
  const styles = useStyles();
  const {
    isDemoMode,
    teamName,
    channelName,
    userDisplayName,
    themeMode,
    setThemeMode,
  } = useTeamsContext();

  return (
    <header className={styles.header}>
      <div className={styles.leftGroup}>
        <div className={styles.teamBadge}>
          <PeopleTeam20Regular />
          <Body1Strong>{teamName}</Body1Strong>
        </div>

        <div className={styles.channelMeta}>
          <Channel20Regular />
          <Caption1>
            #{channelName} · {workspaceName}
          </Caption1>
        </div>

        {isDemoMode ? (
          <Badge appearance="tint" color="brand" shape="rounded">
            Demo Workspace Mode
          </Badge>
        ) : (
          <Badge appearance="tint" color="success" shape="rounded">
            Microsoft Teams Host
          </Badge>
        )}
      </div>

      <div className={styles.rightGroup}>
        <Caption1>{userDisplayName}</Caption1>

        {isDemoMode && (
          <Dropdown
            aria-label="Select Teams theme"
            className={styles.themePicker}
            value={THEME_LABELS[themeMode]}
            selectedOptions={[themeMode]}
            onOptionSelect={(_e, data) => {
              if (
                data.optionValue === 'light' ||
                data.optionValue === 'dark' ||
                data.optionValue === 'contrast'
              ) {
                setThemeMode(data.optionValue);
              }
            }}
          >
            <Option value="light" text="Teams Light">
              <Color20Regular /> Teams Light
            </Option>
            <Option value="dark" text="Teams Dark">
              <Color20Regular /> Teams Dark
            </Option>
            <Option value="contrast" text="High Contrast">
              <Color20Regular /> High Contrast
            </Option>
          </Dropdown>
        )}

        <Button
          appearance={pendingRunCount > 0 ? 'primary' : 'secondary'}
          icon={<Alert20Regular />}
          onClick={onOpenActivityFeed}
        >
          Agent Runs ({agentRunCount})
          {pendingRunCount > 0 && (
            <Badge
              appearance="filled"
              color="warning"
              shape="circular"
              style={{ marginLeft: tokens.spacingHorizontalXS }}
            >
              {pendingRunCount}
            </Badge>
          )}
        </Button>
      </div>
    </header>
  );
}
