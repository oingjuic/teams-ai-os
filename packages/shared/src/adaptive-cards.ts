import type { SimilarTaskMatch } from './schemas/agent-run.js';
import type { SubtaskProposal } from './schemas/subtask-proposal.js';

export type AdaptiveCardTextColor =
  | 'default'
  | 'dark'
  | 'light'
  | 'accent'
  | 'good'
  | 'warning'
  | 'attention';

export interface AdaptiveCardFact {
  title: string;
  value: string;
}

export interface AdaptiveCardSubmitAction {
  type: 'Action.Submit';
  title: string;
  style?: 'default' | 'positive' | 'destructive';
  data: {
    action: 'APPROVE_ALL' | 'REJECT';
    agentRunId: string;
    tenantId?: string;
    channelId?: string;
  };
}

export interface AdaptiveCardTextBlock {
  type: 'TextBlock';
  text: string;
  size?: 'small' | 'default' | 'medium' | 'large' | 'extraLarge';
  weight?: 'lighter' | 'default' | 'bolder';
  color?: AdaptiveCardTextColor;
  wrap?: boolean;
  spacing?: 'none' | 'small' | 'default' | 'medium' | 'large' | 'extraLarge' | 'padding';
  isSubtle?: boolean;
}

export interface AdaptiveCardFactSet {
  type: 'FactSet';
  facts: AdaptiveCardFact[];
  spacing?: 'none' | 'small' | 'default' | 'medium' | 'large' | 'extraLarge' | 'padding';
}

export interface AdaptiveCardContainer {
  type: 'Container';
  style?: 'default' | 'emphasis' | 'good' | 'attention' | 'warning' | 'accent';
  bleed?: boolean;
  separator?: boolean;
  spacing?: 'none' | 'small' | 'default' | 'medium' | 'large' | 'extraLarge' | 'padding';
  items: AdaptiveCardElement[];
}

export type AdaptiveCardElement =
  | AdaptiveCardTextBlock
  | AdaptiveCardFactSet
  | AdaptiveCardContainer;

export interface AdaptiveCard {
  $schema: 'http://adaptivecards.io/schemas/adaptive-card.json';
  type: 'AdaptiveCard';
  version: '1.5';
  msteams: {
    width: 'Full';
  };
  body: AdaptiveCardElement[];
  actions: AdaptiveCardSubmitAction[];
}

export interface SubtaskProposalCardScope {
  tenantId: string;
  channelId: string;
}

function getPriorityColor(priority: SubtaskProposal['priority']): AdaptiveCardTextColor {
  switch (priority) {
    case 'URGENT':
      return 'attention';
    case 'HIGH':
      return 'warning';
    case 'MEDIUM':
      return 'accent';
    case 'LOW':
      return 'default';
  }
}

/**
 * Builds a valid Microsoft Teams Adaptive Card v1.5 payload presenting AI-proposed
 * subtasks for human approval with Approve All / Reject submit actions.
 */
export function buildSubtaskProposalCard(
  agentRunId: string,
  docTitle: string,
  proposals: readonly SubtaskProposal[],
  similarTasksWarning?: string | readonly SimilarTaskMatch[],
  scope?: SubtaskProposalCardScope,
): AdaptiveCard {
  const totalHours = proposals.reduce((sum, item) => sum + item.estimatedHours, 0);
  const roundedHours = Math.round(totalHours * 10) / 10;

  const body: AdaptiveCardElement[] = [
    {
      type: 'TextBlock',
      text: 'AI PRD Breakdown — Review Proposed Tasks',
      size: 'large',
      weight: 'bolder',
      wrap: true,
    },
    {
      type: 'TextBlock',
      text: `Source PRD: **${docTitle}**`,
      wrap: true,
      isSubtle: true,
      spacing: 'small',
    },
    {
      type: 'FactSet',
      spacing: 'small',
      facts: [
        { title: 'Proposed Tasks', value: String(proposals.length) },
        { title: 'Total Estimate', value: `${roundedHours}h` },
        { title: 'Agent Run ID', value: agentRunId },
      ],
    },
  ];

  if (typeof similarTasksWarning === 'string' && similarTasksWarning.trim().length > 0) {
    body.push({
      type: 'Container',
      style: 'warning',
      spacing: 'medium',
      items: [
        {
          type: 'TextBlock',
          text: 'Potential Duplicate Tasks Detected',
          weight: 'bolder',
          color: 'warning',
          wrap: true,
        },
        {
          type: 'TextBlock',
          text: similarTasksWarning.trim(),
          wrap: true,
          spacing: 'small',
        },
      ],
    });
  } else if (Array.isArray(similarTasksWarning) && similarTasksWarning.length > 0) {
    const matches: readonly SimilarTaskMatch[] = similarTasksWarning;
    body.push({
      type: 'Container',
      style: 'warning',
      spacing: 'medium',
      items: [
        {
          type: 'TextBlock',
          text: 'Potential Duplicate Tasks Detected',
          weight: 'bolder',
          color: 'warning',
          wrap: true,
        },
        {
          type: 'FactSet',
          spacing: 'small',
          facts: matches.map((match) => ({
            title: `${match.status} · ${match.priority}`,
            value: `${match.title} (${Math.round(match.similarity * 100)}% match)`,
          })),
        },
      ],
    });
  }

  for (const [index, proposal] of proposals.entries()) {
    body.push({
      type: 'Container',
      style: 'emphasis',
      separator: index > 0,
      spacing: 'medium',
      items: [
        {
          type: 'TextBlock',
          text: `${index + 1}. ${proposal.title}`,
          weight: 'bolder',
          wrap: true,
        },
        {
          type: 'TextBlock',
          text: proposal.description,
          wrap: true,
          spacing: 'small',
        },
        {
          type: 'TextBlock',
          text: `Priority: ${proposal.priority} · Estimate: ${proposal.estimatedHours}h`,
          color: getPriorityColor(proposal.priority),
          size: 'small',
          weight: 'bolder',
          wrap: true,
          spacing: 'small',
        },
        {
          type: 'TextBlock',
          text: `Rationale: ${proposal.rationale}`,
          isSubtle: true,
          size: 'small',
          wrap: true,
          spacing: 'small',
        },
      ],
    });
  }

  const baseData = scope
    ? { agentRunId, tenantId: scope.tenantId, channelId: scope.channelId }
    : { agentRunId };

  return {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    type: 'AdaptiveCard',
    version: '1.5',
    msteams: {
      width: 'Full',
    },
    body,
    actions: [
      {
        type: 'Action.Submit',
        title: `Approve All (${proposals.length})`,
        style: 'positive',
        data: {
          ...baseData,
          action: 'APPROVE_ALL',
        },
      },
      {
        type: 'Action.Submit',
        title: 'Reject',
        style: 'destructive',
        data: {
          ...baseData,
          action: 'REJECT',
        },
      },
    ],
  };
}
