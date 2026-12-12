import { Radio as RadioIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { QUICK_MESSAGES, type ChatMessage, type GameStateView, type PublicPlayer } from '@traque/shared';
import { t } from '../i18n';
import { call } from '../net/socket';
import { useGameStore } from '../store/gameStore';
import { toastError } from './toast';

function messageText(m: ChatMessage): string {
  return m.quick ? t(`radio.quick.${m.quick}`) : (m.text ?? '');
}

/**
 * Radio d'équipe : bouton 📻 (avec pastille de messages non lus) qui ouvre
 * un panneau avec les messages rapides de son équipe et un champ libre.
 * Le serveur ne transmet les messages qu'aux membres du même canal.
 */
export function RadioPanel({ game, me }: { game: GameStateView; me: PublicPlayer }) {
  const chat = useGameStore((s) => s.chat);
  const unread = useGameStore((s) => s.chatUnread);
  const open = useGameStore((s) => s.chatOpen);
  const setOpen = useGameStore((s) => s.setChatOpen);
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const channel = me.status === 'spectator' ? 'spectator' : me.team;
  const quick = channel === 'spectator' ? [] : QUICK_MESSAGES[channel];
  const byId = new Map(game.players.map((p) => [p.id, p]));

  // Toujours afficher le dernier message en bas.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.length, open]);

  // On ferme le panneau en quittant l'écran de jeu.
  useEffect(() => () => setOpen(false), [setOpen]);

  const send = async (content: { text: string } | { quick: (typeof quick)[number] }) => {
    const res = await call('chat:send', content);
    if (!res.ok) toastError(res.error);
    return res.ok;
  };

  return (
    <>
      <button className="dock-btn" onClick={() => setOpen(true)} aria-label={t('radio.button')} data-testid="radio-fab">
        <RadioIcon aria-hidden size={26} strokeWidth={2.25} />
        {unread > 0 && (
          <span className="badge" data-testid="radio-unread">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet radio-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={t('radio.button')}>
            <div className="radio-head">
              <h2 className="screen-title" style={{ fontSize: '1.5rem', margin: 0 }}>
                {t('radio.title', { channel: t(`radio.channels.${channel}`) })}
              </h2>
              <button className="btn btn-ghost radio-close" onClick={() => setOpen(false)} aria-label={t('radio.close')}>
                <X aria-hidden size={24} />
              </button>
            </div>
            <p className="muted small" style={{ margin: 0 }}>{t('radio.private')}</p>

            <div className="radio-list" ref={listRef} data-testid="radio-list">
              {chat.length === 0 && <p className="muted small">{t('radio.empty')}</p>}
              {chat.map((m) => {
                const from = byId.get(m.fromId);
                const mine = m.fromId === game.youId;
                return (
                  <div key={m.id} className={`radio-msg${mine ? ' radio-msg-mine' : ''}`}>
                    <span className="radio-from" style={{ color: from?.color }}>
                      {mine ? t('radio.you') : (from?.name ?? '?')}
                    </span>
                    <span className="radio-text">{messageText(m)}</span>
                  </div>
                );
              })}
            </div>

            {quick.length > 0 && (
              <div className="radio-quick">
                {quick.map((id) => (
                  <button key={id} className="chip-btn" onClick={() => void send({ quick: id })}>
                    {t(`radio.quick.${id}`)}
                  </button>
                ))}
              </div>
            )}

            <form
              className="radio-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const value = text.trim();
                if (value && (await send({ text: value }))) setText('');
              }}
            >
              <input
                className="input"
                value={text}
                maxLength={200}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('radio.placeholder')}
                aria-label={t('radio.placeholder')}
              />
              <button className="btn btn-primary" type="submit" disabled={!text.trim()}>
                {t('radio.send')}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
