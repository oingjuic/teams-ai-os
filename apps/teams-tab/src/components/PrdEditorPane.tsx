import { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Body1Strong,
  Button,
  Caption1,
  Divider,
  Input,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Toolbar,
  ToolbarButton,
  ToolbarDivider,
  makeStyles,
  shorthands,
  tokens,
} from '@fluentui/react-components';
import {
  ArrowRedo20Regular,
  ArrowUndo20Regular,
  Code20Regular,
  DocumentText20Regular,
  People20Regular,
  Sparkle20Filled,
  TextBold20Regular,
  TextBulletListLtr20Regular,
  TextHeader120Regular,
  TextHeader220Regular,
  TextItalic20Regular,
  TextNumberListLtr20Regular,
  TextQuote20Regular,
} from '@fluentui/react-icons';
import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import type { Doc } from '@teams-ai-os/shared';
import { useTeamsContext } from '../context/TeamsContextProvider';

interface PrdEditorPaneProps {
  doc: Doc;
  isBreakingDown: boolean;
  onSaveDoc: (docId: string, patch: { title?: string; content?: string }) => Promise<void>;
  onBreakDownPrd: (docId: string) => Promise<{ proposalCount: number; similarCount: number }>;
}

interface YjsSession {
  docId: string;
  ydoc: Y.Doc;
  provider: WebsocketProvider;
}

type SyncStatus = 'connecting' | 'connected' | 'disconnected';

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
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalM),
    backgroundColor: tokens.colorNeutralBackground1,
  },
  titleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flex: '1 1 260px',
    minWidth: 0,
  },
  titleInput: {
    flex: 1,
    minWidth: '160px',
  },
  actionsGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  toolbar: {
    backgroundColor: tokens.colorNeutralBackground2,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalS),
    flexWrap: 'wrap',
  },
  editorScroll: {
    flex: 1,
    overflowY: 'auto',
    ...shorthands.padding(tokens.spacingVerticalM, tokens.spacingHorizontalL),
    '& .ProseMirror': {
      minHeight: '340px',
      outline: 'none',
      color: tokens.colorNeutralForeground1,
      fontFamily: tokens.fontFamilyBase,
      fontSize: tokens.fontSizeBase300,
      lineHeight: tokens.lineHeightBase400,
    },
    '& .ProseMirror h1': {
      fontSize: tokens.fontSizeHero700,
      lineHeight: tokens.lineHeightHero700,
      fontWeight: tokens.fontWeightSemibold,
      marginTop: tokens.spacingVerticalM,
      marginBottom: tokens.spacingVerticalS,
    },
    '& .ProseMirror h2': {
      fontSize: tokens.fontSizeBase500,
      lineHeight: tokens.lineHeightBase500,
      fontWeight: tokens.fontWeightSemibold,
      marginTop: tokens.spacingVerticalM,
      marginBottom: tokens.spacingVerticalXS,
    },
    '& .ProseMirror p': {
      marginTop: 0,
      marginBottom: tokens.spacingVerticalS,
    },
    '& .ProseMirror ul, & .ProseMirror ol': {
      paddingLeft: tokens.spacingHorizontalXL,
      marginBottom: tokens.spacingVerticalS,
    },
    '& .ProseMirror blockquote': {
      borderLeft: `3px solid ${tokens.colorBrandStroke1}`,
      paddingLeft: tokens.spacingHorizontalM,
      marginLeft: 0,
      color: tokens.colorNeutralForeground2,
    },
    '& .ProseMirror code': {
      fontFamily: tokens.fontFamilyMonospace,
      backgroundColor: tokens.colorNeutralBackground3,
      ...shorthands.padding('1px', tokens.spacingHorizontalXXS),
      borderRadius: tokens.borderRadiusSmall,
    },
    '& .ProseMirror pre': {
      fontFamily: tokens.fontFamilyMonospace,
      backgroundColor: tokens.colorNeutralBackground3,
      ...shorthands.padding(tokens.spacingVerticalS, tokens.spacingHorizontalM),
      borderRadius: tokens.borderRadiusMedium,
      overflowX: 'auto',
    },
    '& .ProseMirror p.is-editor-empty:first-child::before': {
      content: 'attr(data-placeholder)',
      color: tokens.colorNeutralForeground4,
      float: 'left',
      height: 0,
      pointerEvents: 'none',
    },
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalS,
    backgroundColor: tokens.colorNeutralBackground2,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalM),
  },
  loadingBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    minHeight: '320px',
  },
  bannerWrap: {
    ...shorthands.padding(tokens.spacingVerticalXS, tokens.spacingHorizontalM),
  },
});

function getWebSocketBaseUrl(): string {
  if (import.meta.env.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/yjs`;
}

export function PrdEditorPane({
  doc,
  isBreakingDown,
  onSaveDoc,
  onBreakDownPrd,
}: PrdEditorPaneProps) {
  const styles = useStyles();
  const { tenantId, userDisplayName } = useTeamsContext();
  const [session, setSession] = useState<YjsSession | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('connecting');
  const [peerCount, setPeerCount] = useState(1);
  const [titleDraft, setTitleDraft] = useState(doc.title);
  const [breakdownBanner, setBreakdownBanner] = useState<{
    intent: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    setTitleDraft(doc.title);
  }, [doc.id, doc.title]);

  useEffect(() => {
    const ydoc = new Y.Doc();
    const provider = new WebsocketProvider(getWebSocketBaseUrl(), doc.id, ydoc, {
      params: { tenantId },
    });

    provider.awareness.setLocalStateField('user', {
      name: userDisplayName,
    });

    const handleStatus = ({ status }: { status: SyncStatus }) => {
      setSyncStatus(status);
    };

    const handleAwarenessChange = () => {
      setPeerCount(Math.max(1, provider.awareness.getStates().size));
    };

    provider.on('status', handleStatus);
    provider.awareness.on('change', handleAwarenessChange);
    setSession({ docId: doc.id, ydoc, provider });

    return () => {
      provider.off('status', handleStatus);
      provider.awareness.off('change', handleAwarenessChange);
      provider.destroy();
      ydoc.destroy();
      setSession(null);
    };
  }, [doc.id, tenantId, userDisplayName]);

  const handleSaveTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== doc.title) {
      void onSaveDoc(doc.id, { title: trimmed });
    } else {
      setTitleDraft(doc.title);
    }
  };

  return (
    <section className={styles.pane} aria-label="Collaborative PRD Editor">
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <DocumentText20Regular />
          <Input
            aria-label="Document title"
            className={styles.titleInput}
            appearance="underline"
            value={titleDraft}
            onChange={(_e, data) => setTitleDraft(data.value)}
            onBlur={handleSaveTitle}
          />
        </div>

        <div className={styles.actionsGroup}>
          <Badge
            appearance="tint"
            color={
              syncStatus === 'connected'
                ? 'success'
                : syncStatus === 'connecting'
                  ? 'warning'
                  : 'danger'
            }
          >
            Yjs: {syncStatus}
          </Badge>
          <Badge appearance="outline" icon={<People20Regular />}>
            {peerCount} {peerCount === 1 ? 'editor' : 'editors'}
          </Badge>
        </div>
      </div>

      {breakdownBanner && (
        <div className={styles.bannerWrap}>
          <MessageBar intent={breakdownBanner.intent}>
            <MessageBarBody>
              <MessageBarTitle>{breakdownBanner.title}</MessageBarTitle>
              {breakdownBanner.message}
            </MessageBarBody>
          </MessageBar>
        </div>
      )}

      {session && session.docId === doc.id ? (
        <CollaborativeEditorSurface
          key={doc.id}
          doc={doc}
          ydoc={session.ydoc}
          provider={session.provider}
          isBreakingDown={isBreakingDown}
          onSaveContent={(content) => onSaveDoc(doc.id, { content })}
          onBreakDownPrd={async (latestHtml) => {
            setBreakdownBanner(null);
            try {
              const trimmedTitle = titleDraft.trim() || doc.title;
              await onSaveDoc(doc.id, { title: trimmedTitle, content: latestHtml });
              const result = await onBreakDownPrd(doc.id);
              const dupNote =
                result.similarCount > 0
                  ? ` ${result.similarCount} similar existing task(s) flagged via pgvector.`
                  : '';
              setBreakdownBanner({
                intent: 'success',
                title: 'AI Breakdown Ready for Approval',
                message: `Proposed ${result.proposalCount} subtask(s) from "${trimmedTitle}".${dupNote} Review and approve in the Agent Runs drawer.`,
              });
            } catch (err) {
              setBreakdownBanner({
                intent: 'error',
                title: 'AI PRD Breakdown Failed',
                message:
                  err instanceof Error
                    ? err.message
                    : 'Unable to run AI PRD breakdown. Check bot-server logs and OPENAI_API_KEY.',
              });
            }
          }}
        />
      ) : (
        <div className={styles.loadingBox}>
          <Spinner label="Connecting to collaborative Yjs room..." />
        </div>
      )}
    </section>
  );
}

interface CollaborativeEditorSurfaceProps {
  doc: Doc;
  ydoc: Y.Doc;
  provider: WebsocketProvider;
  isBreakingDown: boolean;
  onSaveContent: (content: string) => Promise<void>;
  onBreakDownPrd: (latestHtml: string) => Promise<void>;
}

function CollaborativeEditorSurface({
  doc,
  ydoc,
  provider,
  isBreakingDown,
  onSaveContent,
  onBreakDownPrd,
}: CollaborativeEditorSurfaceProps) {
  const styles = useStyles();
  const hasSeededRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          history: false,
        }),
        Collaboration.configure({
          document: ydoc,
        }),
        Placeholder.configure({
          placeholder: 'Write product requirements, architecture notes, and goals...',
        }),
      ],
      onUpdate: ({ editor: currentEditor }) => {
        if (saveTimerRef.current !== null) {
          window.clearTimeout(saveTimerRef.current);
        }
        setSaveState('saving');
        const html = currentEditor.getHTML();
        saveTimerRef.current = window.setTimeout(() => {
          void onSaveContent(html).then(() => setSaveState('saved'));
        }, 1200);
      },
    },
    [ydoc],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!editor) return;

    const trySeedContent = (isSynced: boolean) => {
      if (!isSynced || hasSeededRef.current || editor.isDestroyed) return;
      hasSeededRef.current = true;

      const fragment = ydoc.getXmlFragment('default');
      if (fragment.length === 0 && doc.content.trim().length > 0) {
        editor.commands.setContent(doc.content, false);
      }
    };

    if (provider.synced) {
      trySeedContent(true);
    }

    provider.on('sync', trySeedContent);
    return () => {
      provider.off('sync', trySeedContent);
    };
  }, [doc.content, editor, provider, ydoc]);

  return (
    <>
      <Toolbar className={styles.toolbar} aria-label="PRD Formatting">
        <ToolbarButton
          aria-label="Bold"
          icon={<TextBold20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('bold') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          aria-label="Italic"
          icon={<TextItalic20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('italic') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <ToolbarDivider />
        <ToolbarButton
          aria-label="Heading 1"
          icon={<TextHeader120Regular />}
          disabled={!editor}
          appearance={editor?.isActive('heading', { level: 1 }) ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
        />
        <ToolbarButton
          aria-label="Heading 2"
          icon={<TextHeader220Regular />}
          disabled={!editor}
          appearance={editor?.isActive('heading', { level: 2 }) ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
        />
        <ToolbarDivider />
        <ToolbarButton
          aria-label="Bullet list"
          icon={<TextBulletListLtr20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('bulletList') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          aria-label="Numbered list"
          icon={<TextNumberListLtr20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('orderedList') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <ToolbarButton
          aria-label="Blockquote"
          icon={<TextQuote20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('blockquote') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        />
        <ToolbarButton
          aria-label="Code block"
          icon={<Code20Regular />}
          disabled={!editor}
          appearance={editor?.isActive('codeBlock') ? 'primary' : 'subtle'}
          onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
        />
        <ToolbarDivider />
        <ToolbarButton
          aria-label="Undo"
          icon={<ArrowUndo20Regular />}
          disabled={!editor?.can().undo()}
          onClick={() => editor?.chain().focus().undo().run()}
        />
        <ToolbarButton
          aria-label="Redo"
          icon={<ArrowRedo20Regular />}
          disabled={!editor?.can().redo()}
          onClick={() => editor?.chain().focus().redo().run()}
        />
      </Toolbar>

      <div className={styles.editorScroll}>
        <EditorContent editor={editor} />
      </div>

      <Divider />

      <div className={styles.footer}>
        <Caption1>
          {saveState === 'saving'
            ? 'Syncing to PostgreSQL...'
            : saveState === 'saved'
              ? 'Saved to PostgreSQL'
              : 'Live Yjs CRDT collaborative session'}
        </Caption1>

        <Button
          appearance="primary"
          disabled={isBreakingDown || !editor}
          icon={isBreakingDown ? <Spinner size="tiny" /> : <Sparkle20Filled />}
          onClick={() => {
            if (!editor) return;
            if (saveTimerRef.current !== null) {
              window.clearTimeout(saveTimerRef.current);
              saveTimerRef.current = null;
            }
            void onBreakDownPrd(editor.getHTML());
          }}
        >
          <Body1Strong>
            {isBreakingDown ? 'Breaking down PRD...' : '✨ Break Down PRD into Tasks'}
          </Body1Strong>
        </Button>
      </div>
    </>
  );
}
