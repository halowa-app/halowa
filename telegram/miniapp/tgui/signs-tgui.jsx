// The signs screen built only from Telegram's own components (TelegramUI, https://github.com/telegram-mini-apps-dev/TelegramUI).
// Loaded on demand by the demo style picker; it reads and changes the same state as the other styles through `api`
// (see signsApi in main.js), so sending, encryption and the remembered people behave the same.
import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppRoot, Avatar, Badge, Caption, Cell, CircularProgress, IconButton, LargeTitle, List, Modal, Multiselectable,
  Placeholder, Section, Selectable, Slider, Switch,
} from '@telegram-apps/telegram-ui';
import '@telegram-apps/telegram-ui/dist/styles.css';

const HOLD_MS = 2600;
const BEATS = [650, 1625, HOLD_MS];

function Emoji({ api, emoji, size = 28 }) {
  return <img src={api.emojiFile(emoji)} alt={emoji} width={size} height={size} draggable={false} style={{ display: 'block', objectFit: 'contain' }} />;
}

function PersonAvatar({ person, size = 40 }) {
  const photo = typeof person.photoUrl === 'string' && person.photoUrl.startsWith('https://') ? person.photoUrl : undefined;
  return (
    <Avatar size={size} src={photo} acronym={(person.name || '?').trim().slice(0, 1).toUpperCase()} />
  );
}

function useApi(api) {
  const [, setTick] = useState(0);
  useEffect(() => api.subscribe(() => setTick(tick => tick + 1)), [api]);
}

// Slide to the end, then keep holding while the ring fills: the same gesture as the other styles,
// drawn with TelegramUI's Slider and CircularProgress.
function SendControl({ api, ready, onSent }) {
  const { t } = api;
  const [value, setValue] = useState(0);
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const pressing = useRef(false);
  const hold = useRef(null);

  const stopHold = () => {
    if (hold.current) cancelAnimationFrame(hold.current.raf);
    hold.current = null;
    setHolding(false);
    setProgress(0);
  };

  const startHold = () => {
    if (hold.current) return;
    setHolding(true);
    const startedAt = performance.now();
    const state = { raf: 0, beat: 0 };
    hold.current = state;
    const tick = now => {
      if (hold.current !== state) return;
      const held = now - startedAt;
      while (state.beat < BEATS.length && held >= BEATS[state.beat]) { api.heartbeat(state.beat === BEATS.length - 1); state.beat += 1; }
      setProgress(Math.min(100, (held / HOLD_MS) * 100));
      if (held >= HOLD_MS) {
        hold.current = null;
        setHolding(false);
        setProgress(0);
        setValue(0);
        api.send().then(onSent);
        return;
      }
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const release = () => {
      if (!pressing.current) return;
      pressing.current = false;
      if (hold.current) api.haptic('start');
      stopHold();
      setValue(0);
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('touchend', release);
    window.addEventListener('mouseup', release);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('touchend', release);
      window.removeEventListener('mouseup', release);
      stopHold();
    };
  }, []);

  return (
    <div onPointerDownCapture={() => { pressing.current = true; }} onTouchStartCapture={() => { pressing.current = true; }}>
      <Slider
        min={0} max={100} step={1} value={value} disabled={!ready}
        getAriaLabel={() => t('slideLabel')}
        onChange={next => {
          setValue(next);
          if (next >= 100 && pressing.current) startHold();
          else if (next < 100 && hold.current) stopHold();
        }}
      />
      <Cell
        before={holding ? <CircularProgress size="medium" progress={progress} /> : null}
        multiline
      >
        {holding ? t('keepHolding') : ready ? t('slideToSend') : t('pickFirstShort')}
      </Cell>
    </div>
  );
}

function SignsScreen({ api }) {
  useApi(api);
  const { t } = api;
  const people = api.people();
  const sel = api.selection();
  const seen = api.seen();
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [story, setStory] = useState(null);
  const [sent, setSent] = useState(null);
  const ready = Boolean(sel.kind && sel.recipients.length);

  // The latest sign from each person, newest first.
  const latest = [];
  for (const sign of api.inbox()) {
    const person = people.find(contact => contact.id === sign.senderId);
    if (person && !latest.some(item => item.person.id === person.id)) latest.push({ person, sign });
  }

  useEffect(() => {
    if (!sent) return undefined;
    const timer = window.setTimeout(() => setSent(null), 2200);
    return () => window.clearTimeout(timer);
  }, [sent]);

  // A sheet covers the tab bar, as Telegram's own sheets do.
  const modalOpen = emojiOpen || Boolean(story) || Boolean(sent);
  useEffect(() => {
    document.getElementById('app')?.classList.toggle('tgui-modal-open', modalOpen);
    return () => document.getElementById('app')?.classList.remove('tgui-modal-open');
  }, [modalOpen]);

  const storySigns = story ? api.inbox().filter(sign => sign.senderId === story.id) : [];

  return (
    <AppRoot appearance={api.appearance()} platform={api.platform()} style={{ minHeight: '100dvh', background: 'var(--tgui--secondary_bg_color)', color: 'var(--tgui--text_color)' }}>
      <List style={{ padding: 'calc(var(--safe-top) + 6px) 0 calc(var(--safe-bottom) + 110px)' }}>
        <LargeTitle weight="1" style={{ padding: '0 20px' }}>{t('signsTitle')}</LargeTitle>

        {api.demoMode ? (
          <Section>
            <Cell onClick={api.openSkinPicker} after={<Caption level="1">{'›'}</Caption>}>{api.skinName()}</Cell>
          </Section>
        ) : null}

        <Section header={t('receivedSigns')}>
          {latest.length ? latest.map(({ person, sign }) => (
            <Cell
              key={person.id}
              before={<PersonAvatar person={person} />}
              titleBadge={sign.at > (seen[person.id] || 0) ? <Badge type="dot" /> : undefined}
              after={<Caption level="1">{api.elapsed(sign.at)}</Caption>}
              subtitle={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Emoji api={api} emoji={sign.emoji || api.kindEmoji[sign.kind]} size={16} />{api.shortPhrase(sign.kind)}</span>}
              onClick={() => { setStory(person); api.markSeen(person.id); }}
            >
              {person.name}
            </Cell>
          )) : <Cell multiline description={t('noSignYet')} />}
        </Section>

        <Section header={t('listSign')}>
          {api.kinds.map(kind => (
            <Cell
              key={kind}
              Component="label"
              before={<Emoji api={api} emoji={api.kindEmoji[kind]} />}
              after={<Selectable name="halo-sign" value={kind} checked={sel.kind === kind} onChange={() => api.setKind(kind)} />}
            >
              {api.shortPhrase(kind)}
            </Cell>
          ))}
          <Cell after={<Emoji api={api} emoji={sel.emoji} size={30} />} onClick={() => setEmojiOpen(true)} description={sel.customEmoji ? null : t('emojiDefault')}>
            {t('emojiTitle')}
          </Cell>
        </Section>

        <Section header={t('listFor')}>
          {people.length ? people.map(person => (
            <Cell
              key={person.id}
              Component="label"
              before={<PersonAvatar person={person} />}
              after={<Multiselectable checked={sel.recipients.includes(person.id)} onChange={event => api.toggleRecipient(person.id, event.target.checked)} />}
            >
              {person.name}
            </Cell>
          )) : <Cell multiline description={t('addApprovedFirst')} />}
        </Section>

        <Section footer={t('encryptHintShort')}>
          <Cell Component="label" after={<Switch checked={sel.sealed} onChange={event => api.setSealed(event.target.checked)} />}>
            {t('encryptSigns')}
          </Cell>
        </Section>

        <Section header={t('sendSection')} footer={api.note()}>
          <SendControl api={api} ready={ready} onSent={result => { if (result.reached.length) setSent(result); }} />
        </Section>
      </List>

      <Modal open={emojiOpen} onOpenChange={setEmojiOpen} header={<Modal.Header>{t('emojiTitle')}</Modal.Header>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, padding: '8px 20px 28px', justifyItems: 'center' }}>
          {api.signEmoji.map(emoji => (
            <IconButton key={emoji} size="l" mode={emoji === sel.emoji ? 'bezeled' : 'gray'} aria-label={emoji} onClick={() => { api.setEmoji(emoji); setEmojiOpen(false); }}>
              <Emoji api={api} emoji={emoji} size={32} />
            </IconButton>
          ))}
        </div>
      </Modal>

      <Modal open={Boolean(story)} onOpenChange={open => { if (!open) setStory(null); }} header={<Modal.Header>{story?.name}</Modal.Header>}>
        <List style={{ paddingBottom: 24 }}>
          <Section>
            {storySigns.length ? storySigns.map(sign => (
              <Cell key={sign.id} before={<Emoji api={api} emoji={sign.emoji || api.kindEmoji[sign.kind]} />} description={api.elapsed(sign.at)}>
                {api.phraseOf(sign.kind)}
              </Cell>
            )) : <Cell description={t('noSignYet')} />}
          </Section>
        </List>
      </Modal>

      <Modal open={Boolean(sent)} onOpenChange={open => { if (!open) setSent(null); }}>
        <Placeholder header={t('sentShort')} description={sent ? t('sentTo', { names: sent.names }) : ''}>
          {sent ? <Emoji api={api} emoji={sent.emoji} size={112} /> : null}
        </Placeholder>
      </Modal>
    </AppRoot>
  );
}

export function mountSignsTgui(container, api) {
  const root = createRoot(container);
  root.render(<SignsScreen api={api} />);
  return { unmount: () => root.unmount() };
}
