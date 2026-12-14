import {
  Badge,
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Card,
  CardHeader,
  Divider,
  DrawerBody,
  DrawerHeader,
  DrawerHeaderTitle,
  OverlayDrawer,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import { Bot24Regular, Dismiss24Regular } from '@fluentui/react-icons';
import { useTeamsContext } from '../context/TeamsContextProvider';

interface ActivityFeedDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const useStyles = makeStyles({
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalM,
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
  },
  factGrid: {
    display: 'grid',
    gridTemplateColumns: 'auto 1fr',
    gap: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalM}`,
    marginTop: tokens.spacingVerticalS,
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalS),
    backgroundColor: tokens.colorNeutralBackground2,
    borderRadius: tokens.borderRadiusMedium,
  },
  factLabel: {
    color: tokens.colorNeutralForeground3,
  },
  metaRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: tokens.spacingVerticalXS,
  },
});

export function ActivityFeedDrawer({ open, onOpenChange }: ActivityFeedDrawerProps) {
  const styles = useStyles();
  const { activityItems, channelName } = useTeamsContext();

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
            <Button
              appearance="subtle"
              aria-label="Close activity feed"
              icon={<Dismiss24Regular />}
              onClick={() => onOpenChange(false)}
            />
          }
        >
          Adaptive Card Activity Feed
        </DrawerHeaderTitle>
        <Caption1>Simulated Teams Channel Stream · #{channelName}</Caption1>
      </DrawerHeader>

      <DrawerBody className={styles.body}>
        {activityItems.map((item) => (
          <Card key={item.id} className={styles.card}>
            <CardHeader
              image={<Bot24Regular />}
              header={<Body1Strong>{item.cardTitle}</Body1Strong>}
              description={
                <Caption1>
                  {item.actor} · {item.timestamp}
                </Caption1>
              }
              action={
                <Badge appearance="tint" color={item.badgeColor}>
                  {item.badgeText}
                </Badge>
              }
            />
            <Body1>{item.cardSubtitle}</Body1>

            {item.facts.length > 0 && (
              <>
                <Divider />
                <div className={styles.factGrid}>
                  {item.facts.map((fact) => (
                    <div key={`${item.id}-${fact.label}`} style={{ display: 'contents' }}>
                      <Caption1 className={styles.factLabel}>{fact.label}</Caption1>
                      <Caption1>{fact.value}</Caption1>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>
        ))}
      </DrawerBody>
    </OverlayDrawer>
  );
}
