// "Express": another take on the signs screen for the demo, in three steps on one screen: who, which sign, then hold.
// The look is Halo's own (Cozy, Ciel palette); Telegram's components (TelegramUI) are used where they help:
// the incoming sign banner, the people chips, the sheets, the encryption switch and the "sent" snackbar.
// It reads and changes the same state as the other styles through `api` (signsApi in main.js).
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppRoot, Banner, Cell, Chip, IconButton, List, Modal, Section, Snackbar, Switch } from '@telegram-apps/telegram-ui';
import '@telegram-apps/telegram-ui/dist/styles.css';

const HOLD_MS = 1400;
const BEATS = [350, 875, HOLD_MS];

// TelegramUI follows the Telegram theme; here its colours and font follow Halo's instead.
const THEME = {
  '--tgui--font-family': 'var(--font)',
  '--tgui--bg_color': 'var(--paper)',
  '--tgui--secondary_bg_color': 'var(--cream)',
  '--tgui--section_bg_color': 'var(--paper)',
  '--tgui--card_bg_color': 'var(--paper)',
  '--tgui--text_color': 'var(--ink)',
  '--tgui--hint_color': 'var(--ink-3)',
  '--tgui--subtitle_text_color': 'var(--ink-2)',
  '--tgui--section_header_text_color': 'var(--ink-3)',
  '--tgui--link_color': 'var(--accent)',
  '--tgui--accent_text_color': 'var(--accent)',
  '--tgui--button_color': 'var(--accent)',
  '--tgui--button_text_color': '#fff',
  '--tgui--toast_accent_color': 'var(--accent-mid)',
  background: 'transparent',
  color: 'var(--ink)',
};

function Emoji({ api, emoji, size = 28 }) {
  return <img className="xp-emoji" src={api.emojiFile(emoji)} alt={emoji} width={size} height={size} draggable={false} />;
}

function PersonAvatar({ person, size = 32 }) {
  const photo = typeof person.photoUrl === 'string' && person.photoUrl.startsWith('https://') ? person.photoUrl : null;
  return (
    <span className="avatar" data-tone={String((Math.abs(Number(person.id) || 0) % 6) + 1)} aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {(person.name || '?').trim().slice(0, 1).toUpperCase()}
      {photo ? <img src={photo} alt="" referrerPolicy="no-referrer" /> : null}
    </span>
  );
}

function useApi(api) {
  const [, setTick] = useState(0);
  useEffect(() => api.subscribe(() => setTick(tick => tick + 1)), [api]);
}

// Press and hold: the button fills from the start edge, the phone beats twice, and the sign leaves when it is full.
// Releasing early empties it. Enter or Space held down does the same from the keyboard.
function HoldButton({ api, ready, label, onSent }) {
  const { t } = api;
  const [progress, setProgress] = useState(0);
  const [sending, setSending] = useState(false);
  const hold = useRef(null);

  const stop = () => {
    if (hold.current) cancelAnimationFrame(hold.current.raf);
    hold.current = null;
    setProgress(0);
  };
  const start = () => {
    if (!ready || sending || hold.current) return;
    const state = { raf: 0, beat: 0, at: performance.now() };
    hold.current = state;
    const tick = now => {
      if (hold.current !== state) return;
      const held = now - state.at;
      while (state.beat < BEATS.length && held >= BEATS[state.beat]) { api.heartbeat(state.beat === BEATS.length - 1); state.beat += 1; }
      setProgress(Math.min(1, held / HOLD_MS));
      if (held >= HOLD_MS) {
        hold.current = null;
        setSending(true);
        api.send().then(result => { setSending(false); setProgress(0); onSent(result); });
        return;
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  };
  const release = () => { if (hold.current) { api.haptic('start'); stop(); } };
  useEffect(() => stop, []);

  return (
    <button
      type="button"
      className={`xp-hold${ready ? ' ready' : ''}${progress > 0 ? ' holding' : ''}`}
      style={{ '--fill': progress }}
      aria-disabled={!ready}
      onPointerDown={event => { event.currentTarget.setPointerCapture?.(event.pointerId); start(); }}
      onPointerUp={release}
      onPointerCancel={release}
      onContextMenu={event => event.preventDefault()}
      onKeyDown={event => { if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) { event.preventDefault(); start(); } }}
      onKeyUp={event => { if (event.key === 'Enter' || event.key === ' ') release(); }}
    >
      <span className="xp-hold-fill" aria-hidden="true" />
      <span className="xp-hold-label">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" className="xp-heart"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" /></svg>
        {sending ? t('xpSending') : progress > 0 ? t('xpKeepHolding') : ready ? label : t('pickFirstShort')}
      </span>
    </button>
  );
}

function ExpressScreen({ api }) {
  useApi(api);
  const { t } = api;
  const people = api.people();
  const sel = api.selection();
  const seen = api.seen();
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  const [story, setStory] = useState(null);
  const [sent, setSent] = useState(null);
  const ready = Boolean(sel.kind && sel.recipients.length);
  const chosen = people.filter(person => sel.recipients.includes(person.id));
  const everyone = people.length > 0 && chosen.length === people.length;

  // The newest sign not seen yet, shown as a banner; older ones stay one tap away.
  const unread = api.inbox().find(sign => {
    const person = people.find(contact => contact.id === sign.senderId);
    return person && sign.at > (seen[person.id] || 0);
  });
  const unreadFrom = unread && people.find(contact => contact.id === unread.senderId);
  const storySigns = story ? api.inbox().filter(sign => sign.senderId === story.id) : [];

  const modalOpen = emojiOpen || lockOpen || Boolean(story);
  useEffect(() => {
    document.getElementById('app')?.classList.toggle('tgui-modal-open', modalOpen);
    return () => document.getElementById('app')?.classList.remove('tgui-modal-open');
  }, [modalOpen]);

  const toggleEveryone = () => {
    for (const person of people) api.toggleRecipient(person.id, !everyone);
  };

  return (
    <AppRoot appearance="light" platform={api.platform()} style={THEME} className="xp">
      <div className="xp-page">
        {unreadFrom ? (
          <Banner
            type="inline"
            className="xp-banner"
            before={<PersonAvatar person={unreadFrom} size={44} />}
            header={unreadFrom.name}
            subheader={<span className="xp-inline"><Emoji api={api} emoji={unread.emoji || api.kindEmoji[unread.kind]} size={16} />{api.shortPhrase(unread.kind)}</span>}
            description={api.elapsed(unread.at)}
            onClick={() => { setStory(unreadFrom); api.markSeen(unreadFrom.id); }}
            onCloseIcon={event => { event.stopPropagation(); api.markSeen(unreadFrom.id); }}
          />
        ) : null}

        <h2 className="xp-step"><span>1</span>{t('xpWho')}</h2>
        <div className="xp-chips">
          {people.length > 1 ? (
            <Chip Component="button" type="button" mode={everyone ? 'elevated' : 'outline'} className={`xp-chip${everyone ? ' on' : ''}`} aria-pressed={everyone} onClick={toggleEveryone}>
              {t('xpEveryone')}
            </Chip>
          ) : null}
          {people.map(person => {
            const on = sel.recipients.includes(person.id);
            return (
              <Chip
                key={person.id}
                Component="button"
                type="button"
                mode={on ? 'elevated' : 'outline'}
                className={`xp-chip${on ? ' on' : ''}`}
                aria-pressed={on}
                before={<PersonAvatar person={person} size={26} />}
                onClick={() => api.toggleRecipient(person.id, !on)}
              >
                {person.name}
              </Chip>
            );
          })}
          {!people.length ? <p className="xp-empty">{t('addApprovedFirst')}</p> : null}
        </div>

        <h2 className="xp-step"><span>2</span>{t('xpWhich')}</h2>
        <div className="xp-tiles">
          {api.kinds.map(kind => {
            const on = sel.kind === kind;
            return (
              <button key={kind} type="button" className={`xp-tile${on ? ' on' : ''}`} aria-pressed={on} onClick={() => api.setKind(kind)}>
                <Emoji api={api} emoji={on ? sel.emoji : api.kindEmoji[kind]} size={30} />
                <span>{api.shortPhrase(kind)}</span>
              </button>
            );
          })}
        </div>
        <div className="xp-tools">
          <Chip Component="button" type="button" mode="mono" before={<Emoji api={api} emoji={sel.emoji} size={18} />} onClick={() => setEmojiOpen(true)}>
            {t('xpChangeEmoji')}
          </Chip>
          <Chip Component="button" type="button" mode="mono" onClick={() => setLockOpen(true)}
            before={<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" />{sel.sealed ? <path d="M8 11V8a4 4 0 0 1 8 0v3" /> : <path d="M8 11V8a4 4 0 0 1 7.5-2" />}</svg>}>
            {sel.sealed ? t('xpSealed') : t('xpPlain')}
          </Chip>
        </div>
        {api.demoMode ? <p className="xp-note">{t('xpDemo')}</p> : null}
      </div>

      <div className="xp-dock">
        {ready ? <p className="xp-summary">{t('forNames', { names: api.listOf(sel.recipients) })}</p> : null}
        <HoldButton api={api} ready={ready} label={t('xpHold')} onSent={result => { if (result.reached.length) setSent(result); }} />
      </div>

      {sent ? (
        <Snackbar
          className="xp-snackbar"
          before={<Emoji api={api} emoji={sent.emoji} size={28} />}
          description={sent.note}
          duration={3500}
          onClose={() => setSent(null)}
        >
          {t('sentTo', { names: sent.names })}
        </Snackbar>
      ) : null}

      <Modal open={emojiOpen} onOpenChange={setEmojiOpen} header={<Modal.Header>{t('emojiTitle')}</Modal.Header>}>
        <div className="xp-emoji-grid">
          {api.signEmoji.map(emoji => (
            <IconButton key={emoji} size="l" mode={emoji === sel.emoji ? 'bezeled' : 'plain'} aria-label={emoji} aria-pressed={emoji === sel.emoji} onClick={() => { api.setEmoji(emoji); setEmojiOpen(false); }}>
              <Emoji api={api} emoji={emoji} size={34} />
            </IconButton>
          ))}
        </div>
      </Modal>

      <Modal open={lockOpen} onOpenChange={setLockOpen} header={<Modal.Header>{t('encryptSigns')}</Modal.Header>}>
        <List className="xp-sheet-list">
          <Section footer={t('encryptHintShort')}>
            <Cell Component="label" after={<Switch checked={sel.sealed} onChange={event => api.setSealed(event.target.checked)} />}>
              {t('encryptSigns')}
            </Cell>
          </Section>
        </List>
      </Modal>

      <Modal open={Boolean(story)} onOpenChange={open => { if (!open) setStory(null); }} header={<Modal.Header>{story?.name}</Modal.Header>}>
        <List className="xp-sheet-list">
          <Section header={t('receivedSigns')}>
            {storySigns.map(sign => (
              <Cell key={sign.id} before={<Emoji api={api} emoji={sign.emoji || api.kindEmoji[sign.kind]} />} description={api.elapsed(sign.at)}>
                {api.phraseOf(sign.kind)}
              </Cell>
            ))}
          </Section>
        </List>
      </Modal>
    </AppRoot>
  );
}

export function mountSignsExpress(container, api) {
  const root = createRoot(container);
  root.render(<ExpressScreen api={api} />);
  return { unmount: () => root.unmount() };
}
