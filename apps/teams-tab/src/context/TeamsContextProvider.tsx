import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  FluentProvider,
  makeStyles,
  teamsHighContrastTheme,
  tokens,
  webDarkTheme,
  webLightTheme,
  type Theme,
} from '@fluentui/react-components';
import { app } from '@microsoft/teams-js';
import type { ActivityCardItem, TeamsThemeMode } from '../types/workspace';

export interface TeamsContextValue {
  isReady: boolean;
  isDemoMode: boolean;
  tenantId: string;
  channelId: string;
  userObjectId: string;
  userDisplayName: string;
  teamName: string;
  channelName: string;
  themeMode: TeamsThemeMode;
  setThemeMode: (mode: TeamsThemeMode) => void;
  activityItems: ActivityCardItem[];
  pushActivityItem: (item: Omit<ActivityCardItem, 'id' | 'timestamp'>) => void;
}

const DEMO_CONTEXT = {
  tenantId: 'demo-tenant-001',
  channelId: 'demo-channel-general',
  userObjectId: 'demo-user-alex',
  userDisplayName: 'Alex Rivera (Demo)',
  teamName: 'Teams AI Workspace OS',
  channelName: 'General',
};

const INITIAL_DEMO_ACTIVITY: ActivityCardItem[] = [
  {
    id: 'seed-card-1',
    timestamp: 'Just now',
    actor: 'Workspace OS Bot',
    cardTitle: 'Channel Workspace Initialized',
    cardSubtitle: 'Collaborative PRD & Kanban board synced with PostgreSQL + Yjs.',
    badgeText: 'Adaptive Card',
    badgeColor: 'brand',
    facts: [
      { label: 'Channel', value: '#General' },
      { label: 'Isolation', value: 'tenantId + channelId' },
    ],
  },
  {
    id: 'seed-card-2',
    timestamp: '2m ago',
    actor: 'Triage Agent',
    cardTitle: 'Action Required: Entra ID Consent',
    cardSubtitle: 'Task blocked awaiting tenant admin approval for Graph webhooks.',
    badgeText: 'BLOCKED',
    badgeColor: 'warning',
    facts: [
      { label: 'Task', value: 'Provision Azure Bot registration' },
      { label: 'Priority', value: 'MEDIUM' },
    ],
  },
];

const THEME_MAP: Record<TeamsThemeMode, Theme> = {
  light: webLightTheme,
  dark: webDarkTheme,
  contrast: teamsHighContrastTheme,
};

function mapTeamsTheme(teamsTheme?: string): TeamsThemeMode {
  if (teamsTheme === 'dark') return 'dark';
  if (teamsTheme === 'contrast') return 'contrast';
  return 'light';
}

const useStyles = makeStyles({
  providerRoot: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
  },
});

const TeamsContext = createContext<TeamsContextValue | null>(null);

export function TeamsContextProvider({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const [isReady, setIsReady] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [tenantId, setTenantId] = useState(DEMO_CONTEXT.tenantId);
  const [channelId, setChannelId] = useState(DEMO_CONTEXT.channelId);
  const [userObjectId, setUserObjectId] = useState(DEMO_CONTEXT.userObjectId);
  const [userDisplayName, setUserDisplayName] = useState(DEMO_CONTEXT.userDisplayName);
  const [teamName, setTeamName] = useState(DEMO_CONTEXT.teamName);
  const [channelName, setChannelName] = useState(DEMO_CONTEXT.channelName);
  const [themeMode, setThemeMode] = useState<TeamsThemeMode>('light');
  const [activityItems, setActivityItems] = useState<ActivityCardItem[]>(INITIAL_DEMO_ACTIVITY);

  useEffect(() => {
    let active = true;

    async function initTeams() {
      try {
        await Promise.race([
          app.initialize(),
          new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Teams SDK initialization timed out')), 650);
          }),
        ]);

        const ctx = await app.getContext();
        if (!active) return;

        setIsDemoMode(false);
        setTenantId(ctx.user?.tenant?.id || DEMO_CONTEXT.tenantId);
        setChannelId(ctx.channel?.id || DEMO_CONTEXT.channelId);
        setUserObjectId(ctx.user?.id || DEMO_CONTEXT.userObjectId);
        setUserDisplayName(
          ctx.user?.displayName || ctx.user?.userPrincipalName || 'Teams Member',
        );
        setTeamName(ctx.team?.displayName || 'Microsoft Teams');
        setChannelName(ctx.channel?.displayName || 'Channel');
        setThemeMode(mapTeamsTheme(ctx.app?.theme));

        app.registerOnThemeChangeHandler((nextTheme) => {
          setThemeMode(mapTeamsTheme(nextTheme));
        });
      } catch {
        if (!active) return;
        setIsDemoMode(true);
        setTenantId(DEMO_CONTEXT.tenantId);
        setChannelId(DEMO_CONTEXT.channelId);
        setUserObjectId(DEMO_CONTEXT.userObjectId);
        setUserDisplayName(DEMO_CONTEXT.userDisplayName);
        setTeamName(DEMO_CONTEXT.teamName);
        setChannelName(DEMO_CONTEXT.channelName);
      } finally {
        if (active) {
          setIsReady(true);
        }
      }
    }

    void initTeams();
    return () => {
      active = false;
    };
  }, []);

  const pushActivityItem = useCallback(
    (item: Omit<ActivityCardItem, 'id' | 'timestamp'>) => {
      const next: ActivityCardItem = {
        ...item,
        id: crypto.randomUUID(),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setActivityItems((prev) => [next, ...prev].slice(0, 30));
    },
    [],
  );

  const value = useMemo<TeamsContextValue>(
    () => ({
      isReady,
      isDemoMode,
      tenantId,
      channelId,
      userObjectId,
      userDisplayName,
      teamName,
      channelName,
      themeMode,
      setThemeMode,
      activityItems,
      pushActivityItem,
    }),
    [
      isReady,
      isDemoMode,
      tenantId,
      channelId,
      userObjectId,
      userDisplayName,
      teamName,
      channelName,
      themeMode,
      activityItems,
      pushActivityItem,
    ],
  );

  return (
    <TeamsContext.Provider value={value}>
      <FluentProvider theme={THEME_MAP[themeMode]} className={styles.providerRoot}>
        {children}
      </FluentProvider>
    </TeamsContext.Provider>
  );
}

export function useTeamsContext(): TeamsContextValue {
  const ctx = useContext(TeamsContext);
  if (!ctx) {
    throw new Error('useTeamsContext must be used inside TeamsContextProvider');
  }
  return ctx;
}
