// The reader settings panel (#290): a "Reader settings" button in the reader's
// toolbar, opening a small panel of switches beneath it. Both apps' `/reader`
// draw it; each passes its own groups and switches.
//
// STYLED INLINE, like every shared React component: Tailwind does not scan
// packages/shared, and a token an app declares is not always one it emits, so
// every token carries a literal fallback. The one exception is the trigger
// button, whose classes come from the app (`buttonClassName`) so it matches the
// toolbar beside it: a class string written in an app's own source is scanned.
//
// It is a disclosure, not a dialog. The panel follows the button in the tab
// order and nothing traps focus. Escape, a press outside, or the button again
// closes it; Escape and the button leave focus on the button.
//
// A one-time notice (`notice`) can point at the button: a small callout under
// it that says what moved here. Opening the panel or its ✕ dismisses it; the
// app decides when it is shown (see `useOneTimeNotice`).
//
// Clicks inside it go no further than it. Each reader closes its word popup on
// any click that reaches the page, and a switch flipped while a popup is open
// is meant to change that popup in place, not close it.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { PopupSettings } from '../reader-settings';
import ToggleSwitch from './ToggleSwitch';

export interface ReaderSettingItem {
  /** Passed back to `onToggle`. */
  key: string;
  label: string;
  on: boolean;
  /** A tooltip with more than the label says. */
  title?: string;
}

export interface ReaderSettingGroup {
  title: string;
  /** One line under the title. */
  description?: string;
  items: ReaderSettingItem[];
}

/**
 * The "Word popup" group, the same on both sites: what a tapped word shows.
 * An app puts its own text switches in a group before it.
 */
export function popupSettingsGroup(settings: PopupSettings): ReaderSettingGroup {
  return {
    title: 'Word popup',
    description: 'What a tapped word shows',
    items: [
      { key: 'popupParsing', label: 'Parsing', on: settings.popupParsing },
      { key: 'popupGloss', label: 'Gloss', on: settings.popupGloss },
      { key: 'popupFrequency', label: 'Frequency', on: settings.popupFrequency },
    ],
  };
}

/** The panel's width wherever the viewport has room for it. */
export const PANEL_WIDTH = 320;
/** Clearance from the viewport's edges, as the page's own side gutter. */
export const PANEL_MARGIN = 16;
/** The notice callout's width where there is room. */
export const NOTICE_WIDTH = 260;

/**
 * Where the panel goes, as a left offset from its wrapper and a width: its
 * right edge under the button's, slid left or right to stay inside the
 * viewport, and the full width less the margins on a narrow screen. Pure, so
 * it is tested without a layout engine.
 */
export function panelBox(
  button: { left: number; right: number },
  wrapperLeft: number,
  viewportWidth: number,
  maxWidth: number = PANEL_WIDTH,
): { left: number; width: number } {
  const width = Math.max(0, Math.min(maxWidth, viewportWidth - PANEL_MARGIN * 2));
  const wanted = button.right - width;
  const left = Math.max(PANEL_MARGIN, Math.min(wanted, viewportWidth - PANEL_MARGIN - width));
  return { left: left - wrapperLeft, width };
}

function GearIcon() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export default function ReaderSettingsPanel({
  groups,
  onToggle,
  accent,
  buttonClassName,
  className,
  label = 'Reader settings',
  defaultOpen = false,
  notice,
}: {
  groups: ReaderSettingGroup[];
  onToggle: (key: string) => void;
  /** The app's accent, token-with-fallback, for the switches. */
  accent: string;
  /** The app's own toolbar button classes. */
  buttonClassName?: string;
  /** Classes for the wrapper, which is what sits in the toolbar (`ml-auto`). */
  className?: string;
  label?: string;
  /** Open on first render: for tests and screenshots. */
  defaultOpen?: boolean;
  /** A one-time callout under the button, shown while the panel is shut. */
  notice?: { text: string; onDismiss: () => void } | null;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const [noticeBox, setNoticeBox] = useState<{ left: number; width: number } | null>(null);
  const showNotice = Boolean(notice) && !open;
  const noticeId = `${useId()}-notice`;
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  // Placed before paint, so the panel never flashes at the wrong edge.
  useLayoutEffect(() => {
    if (!open && !showNotice) return;
    const place = () => {
      if (!wrapper.current || !button.current) return;
      const at = button.current.getBoundingClientRect();
      const from = wrapper.current.getBoundingClientRect().left;
      const viewport = document.documentElement.clientWidth || window.innerWidth;
      setBox(panelBox(at, from, viewport));
      setNoticeBox(panelBox(at, from, viewport, NOTICE_WIDTH));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, showNotice]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(true);
    };
    const onPointer = (e: Event) => {
      if (wrapper.current && !wrapper.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: stopPropagation only; see the header
    // biome-ignore lint/a11y/noStaticElementInteractions: stopPropagation keeps the word popup open
    <div
      ref={wrapper}
      className={className}
      style={{ position: 'relative', display: 'inline-block' }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-describedby={showNotice ? noticeId : undefined}
        onClick={() => {
          if (open) return close(true);
          notice?.onDismiss();
          setOpen(true);
        }}
        className={buttonClassName}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}
      >
        <GearIcon />
        {label}
      </button>

      {showNotice && notice && (
        <div
          id={noticeId}
          role="note"
          data-testid="reader-settings-notice"
          style={{
            position: 'absolute',
            top: 'calc(100% + 10px)',
            ...(noticeBox
              ? { left: `${noticeBox.left}px`, width: `${noticeBox.width}px` }
              : { right: 0, width: `${NOTICE_WIDTH}px` }),
            zIndex: 30,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.5rem',
            padding: '0.625rem 0.75rem',
            backgroundColor: 'var(--color-text, #1F2937)',
            color: 'var(--color-bg-card, #FFFFFF)',
            borderRadius: '0.625rem',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.2)',
            fontSize: '0.8125rem',
            lineHeight: 1.4,
            textAlign: 'start',
          }}
        >
          <span style={{ flex: 1 }}>{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => notice.onDismiss()}
            style={{
              flexShrink: 0,
              background: 'none',
              border: 'none',
              padding: '0 0.125rem',
              color: 'inherit',
              opacity: 0.8,
              cursor: 'pointer',
              fontSize: '0.75rem',
              lineHeight: 1.4,
            }}
          >
            ✕
          </button>
        </div>
      )}

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={label}
          data-testid="reader-settings-panel"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            ...(box
              ? { left: `${box.left}px`, width: `${box.width}px` }
              : { right: 0, width: `${PANEL_WIDTH}px` }),
            zIndex: 40,
            boxSizing: 'border-box',
            padding: '0.75rem 1rem 1rem',
            backgroundColor: 'var(--color-bg-card, #FFFFFF)',
            border: '1px solid var(--color-border, #E5E7EB)',
            borderRadius: '0.75rem',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
            color: 'var(--color-text, #1F2937)',
            textAlign: 'start',
          }}
        >
          {groups.map((group, g) => {
            const headingId = `${panelId}-g${g}`;
            return (
              <div
                key={group.title}
                role="group"
                aria-labelledby={headingId}
                style={{
                  paddingTop: g === 0 ? 0 : '0.75rem',
                  marginTop: g === 0 ? 0 : '0.75rem',
                  borderTop: g === 0 ? 'none' : '1px solid var(--color-border, #E5E7EB)',
                }}
              >
                <p
                  id={headingId}
                  style={{
                    margin: 0,
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    color: 'var(--color-text-muted, #6B7280)',
                  }}
                >
                  {group.title}
                </p>
                {group.description && (
                  <p
                    style={{
                      margin: '0.125rem 0 0',
                      fontSize: '0.75rem',
                      lineHeight: 1.4,
                      color: 'var(--color-text-muted, #6B7280)',
                    }}
                  >
                    {group.description}
                  </p>
                )}
                <div style={{ marginTop: '0.375rem' }}>
                  {group.items.map((item) => (
                    <ToggleSwitch
                      key={item.key}
                      checked={item.on}
                      onChange={() => onToggle(item.key)}
                      label={item.label}
                      title={item.title}
                      accent={accent}
                      block
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
