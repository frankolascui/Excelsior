// Pantalla de Amigos (V2): tu perfil con foto, biografía y tag; añadir por tag; solicitudes; amigos y recomendados.
import { sureThen } from './confirm';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Game } from './screens';
import { RequireAccount } from './account';
import { adminReadOnly, useCloud } from './cloud';
import { sfx } from './sfx';
import { ATTRIBUTES } from './attributes';
import { AvatarPortrait, initialOf } from './portrait';
import { freshMe, Leaderboard } from './ranking-ui';
import {
  acceptRequest, BIO_MAX, findByTag, refreshSocial, relationWith, removeRelation, sendRequest, setBio, setPhoto, shrinkPhoto, useSocial,
  type PublicProfile, type Relation,
} from './social';
import { Icon } from './icons';
import { InfoTip } from './infotip';
import { inviteLink } from './invite';
import { Fold } from './fold';

export function Face({ p, size = 56 }: { p: Pick<PublicProfile, 'name' | 'photo' | 'avatar_index' | 'avatar_name'>; size?: number }) {
  return <AvatarPortrait tier={p.avatar_index} label={initialOf(p.name)} photo={p.photo ?? undefined} size={size} title={p.avatar_name} />;
}

/** Botón según la relación: añadir, pendiente, aceptar o ya amigos. */
function RelationButton({ game, p, rel }: { game: Game; p: PublicProfile; rel: Relation }) {
  const [busy, setBusy] = useState(false);
  async function go(fn: () => Promise<string | null>) {
    setBusy(true);
    const err = await fn();
    setBusy(false);
    if (err) { sfx.error(); game.toast(err, 'info'); }
  }
  if (rel === 'self') return <span className="muted small-text">Eres tú</span>;
  if (rel === 'friend') return <span className="friend-badge"><Icon name="user-check" /> Amigos</span>;
  if (rel === 'outgoing') return <button className="ghost small" disabled={busy} onClick={() => go(() => removeRelation(p.user_id, game.state))}><Icon name="x" /> Cancelar solicitud</button>;
  if (rel === 'incoming') return <button className="primary small" disabled={busy} onClick={() => go(() => acceptRequest(p.user_id, game.state))}><Icon name="check" /> Aceptar</button>;
  return <button className="primary small" disabled={busy} onClick={() => go(async () => { const e = await sendRequest(p, game.state); if (!e) { sfx.confirm(); game.toast(`Solicitud enviada a ${p.name}`, 'info'); } return e; })}><Icon name="user-plus" /> Añadir</button>;
}

export function ProfileDialog({ game, p, onClose }: { game: Game; p: PublicProfile; onClose: () => void }) {
  const { rows } = useSocial();
  const me = useCloud().userId!;
  const rel = relationWith(me, p.user_id, rows);
  const [confirm, setConfirm] = useState(false);
  const attrs = p.stats?.attrs ?? {};
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="pf-h" onClick={onClose}>
      <div className="overlay-card profile-card" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn close-x" onClick={onClose} aria-label="Cerrar"><Icon name="x" /></button>
        <div className="profile-head">
          <Face p={p} size={120} />
          <div>
            <h2 id="pf-h">{p.name}</h2>
            <p className="mono tag-line">{p.tag}</p>
            {p.stats?.title && <p className="title-tag small-text">«{p.stats.title}»</p>}
            <p className="muted small-text">Nivel {p.level} · {p.avatar_name}{p.mutual ? ` · ${p.mutual} ${p.mutual === 1 ? 'amigo' : 'amigos'} en común` : ''}</p>
          </div>
        </div>
        {p.bio ? <p className="profile-bio">{p.bio}</p> : <p className="muted small-text">Sin biografía todavía.</p>}
        <ul className="profile-attrs">
          {ATTRIBUTES.filter((a) => attrs[a.id]).map((a) => (
            <li key={a.id}><Icon name={a.icon} className={`attr-ico a-${a.id}`} /> {a.name} <strong className="mono">Nv {attrs[a.id]}</strong></li>
          ))}
        </ul>
        <div className="profile-stats mono">
          <span><Icon name="trophy" /> {p.stats?.achievements ?? 0} logros</span>
          {!!p.stats?.trophies && <span><Icon name="medal" /> {p.stats.trophies} {p.stats.trophies === 1 ? 'trofeo' : 'trofeos'}</span>}
          <span><Icon name="hourglass" /> {p.stats?.deepHours ?? 0} h de Deep Work</span>
          <span><Icon name="crossed-swords" /> {p.stats?.bosses ?? 0} bosses</span>
        </div>
        <div className="row">
          <RelationButton game={game} p={p} rel={rel} />
          {rel === 'incoming' && <button className="ghost small" onClick={() => void removeRelation(p.user_id, game.state)}><Icon name="x" /> Rechazar</button>}
          {rel === 'friend' && (confirm
            ? <button className="ghost small danger-text" onClick={() => { void removeRelation(p.user_id, game.state); onClose(); }}>Sí, eliminar a {p.name}</button>
            : <button className="link" onClick={() => setConfirm(true)}>Eliminar amigo</button>)}
        </div>
      </div>
    </div>
  );
}

function PersonRow({ p, onOpen, children, size = 52, className = '' }: { p: PublicProfile; onOpen: () => void; children?: ReactNode; size?: number; className?: string }) {
  return (
    <li className={`item person${className}`}>
      <button className="person-main" onClick={onOpen} aria-label={`Ver perfil de ${p.name}`}>
        <Face p={p} size={size} />
        <span className="item-body">
          <span className="item-title">{p.name} <span className="muted mono small-text">{p.tag.slice(p.tag.indexOf('#'))}</span></span>
          <span className="muted small-text">Nv {p.level} · {p.avatar_name}{p.mutual ? ` · ${p.mutual} en común` : ''}</span>
        </span>
      </button>
      <span className="item-actions">{children}</span>
    </li>
  );
}

function MyProfile({ game, bare = false }: { game: Game; bare?: boolean }) {
  const { state, act, toast } = game;
  const { me } = useSocial();
  const [bio, setBioText] = useState(state.profile?.bio ?? '');
  const file = useRef<HTMLInputElement>(null);
  const dirty = bio.trim() !== (state.profile?.bio ?? '');
  async function pick(f: File | undefined) {
    if (!f) return;
    try {
      const url = await shrinkPhoto(f);
      act((s) => setPhoto(s, url));
      sfx.saved();
      toast('Foto de perfil actualizada', 'info');
    } catch {
      sfx.error();
      toast('No se pudo usar esa imagen. Prueba con otra (JPG o PNG).', 'info');
    }
  }
  async function copyTag() {
    if (!me) return;
    try {
      await navigator.clipboard.writeText(me.tag);
      toast('Tag copiado: pásaselo a tus amigos', 'info');
    } catch {
      toast(`Tu tag es ${me.tag}`, 'info');
    }
  }
  /** Comparte un enlace con tu tag: quien lo abre y entra te manda solicitud solo. */
  async function shareInvite() {
    if (!me) return;
    const url = inviteLink(me.tag);
    const text = `Únete a mí en Excelsior RPG: convierte tu vida en un RPG. Al entrar seremos amigos (mi tag: ${me.tag}).`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Excelsior RPG', text, url });
        return;
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return; // cerró el menú de compartir
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      toast('Enlace de invitación copiado: pégalo en WhatsApp o donde quieras', 'info');
    } catch {
      toast(`Tu enlace: ${url}`, 'info');
    }
  }
  function save(e: FormEvent) {
    e.preventDefault();
    act((s) => setBio(s, bio));
    sfx.saved();
    toast('Biografía guardada', 'info');
  }
  return (
    <section className={bare ? 'my-profile bare' : 'panel my-profile'} aria-labelledby={bare ? undefined : 'myp-h'} aria-label={bare ? 'Tu perfil' : undefined}>
      {!bare && <header className="panel-head"><h3 id="myp-h">Tu perfil</h3></header>}
      <div className="profile-head">
        <button className="photo-btn" onClick={() => file.current?.click()} aria-label="Cambiar foto de perfil" title="Cambiar foto">
          <AvatarPortrait tier={me?.avatar_index ?? 0} label={initialOf(state.profile?.name)} photo={state.profile?.photo} size={110} />
          <span className="photo-edit"><Icon name="camera" /></span>
        </button>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} data-testid="photo-input" />
        <div>
          <h2>{state.profile?.name}</h2>
          {me ? (
            <button className="tag-chip mono" onClick={copyTag} title="Copiar tag">{me.tag} <Icon name="copy" /></button>
          ) : <p className="muted small-text">Creando tu tag…</p>}
          <InfoTip label="Cómo te añaden"><p>Tus amigos te añaden con este tag, o mándales tu enlace: al entrar con él te llega su solicitud sola.</p></InfoTip>
          {me && <button className="primary small invite-btn" onClick={() => void shareInvite()}><Icon name="send" /> Invitar a un amigo</button>}
          {state.profile?.photo && <button className="link" onClick={() => sureThen({ title: '¿Quitar tu foto de perfil?', confirmLabel: 'Quitar foto' }, () => act((s) => setPhoto(s, null)))}>Quitar foto</button>}
        </div>
      </div>
      <form className="bio-form" onSubmit={save}>
        <label htmlFor="bio" className="scale-label">Biografía</label>
        <textarea id="bio" rows={3} maxLength={BIO_MAX} value={bio} onChange={(e) => setBioText(e.target.value)} placeholder="Quién eres, qué estás construyendo, qué te mueve…" />
        <div className="row">
          <button className="primary small" disabled={!dirty}><Icon name="save" /> Guardar biografía</button>
          <span className="muted small-text mono">{bio.length}/{BIO_MAX}</span>
        </div>
      </form>
    </section>
  );
}

function AddByTag({ game, open, bare = false }: { game: Game; open: (p: PublicProfile) => void; bare?: boolean }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<PublicProfile | null | 'invalid' | 'none' | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const { rows } = useSocial();
  const me = useCloud().userId!;
  async function search(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await findByTag(q);
      setRes(r === null ? 'none' : r);
    } catch (err) {
      sfx.error();
      game.toast((err as Error).message, 'info');
    }
    setBusy(false);
  }
  const Wrap = bare ? 'div' : 'section';
  return (
    <Wrap className={bare ? 'add-friend-bare' : 'panel'} aria-labelledby={bare ? undefined : 'add-h'}>
      {!bare && <header className="panel-head"><h3 id="add-h">Añadir amigo</h3></header>}
      <form className="row add-friend" onSubmit={search}>
        <input id="friend-tag" value={q} onChange={(e) => { setQ(e.target.value); setRes(undefined); }} placeholder="Nombre#1234" aria-label="Tag de tu amigo" autoComplete="off" />
        <button className="secondary" disabled={busy || !q.trim()}><Icon name="search" /> {busy ? 'Buscando…' : 'Buscar'}</button>
      </form>
      {res === 'invalid' && <p className="error-text">Un tag es así: <span className="mono">Nombre#1234</span>.</p>}
      {res === 'none' && <p className="muted">No hay nadie con ese tag. Revisa el número.</p>}
      {res && typeof res === 'object' && (
        <ul className="list"><PersonRow p={res} onOpen={() => open(res)}><RelationButton game={game} p={res} rel={relationWith(me, res.user_id, rows)} /></PersonRow></ul>
      )}
    </Wrap>
  );
}

/** Modo admin: lo social se ve con tu cuenta real, pero solo para mirar. */
export function AdminSocialNote() {
  useCloud(); // se repinta al cambiar de cuenta
  if (!adminReadOnly()) return null;
  return (
    <section className="panel admin-note">
      <p className="hint"><Icon name="wrench" /> <strong>Modo admin:</strong> ves tus amigos y tu gremio reales solo para mirar. La partida de pruebas no se publica en tu perfil ni aporta al gremio, y desde aquí no se puede cambiar nada de tu cuenta.</p>
    </section>
  );
}

function FriendsBody({ game }: { game: Game }) {
  const { state } = game;
  const me = useCloud().userId!;
  const social = useSocial();
  const [open, setOpen] = useState<PublicProfile | null>(null);
  useEffect(() => { void refreshSocial(game.state); }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = (r: { requester: string; addressee: string }) => (r.requester === me ? r.addressee : r.requester);
  const person = (id: string) => social.people[id];
  const friends = social.rows.filter((r) => r.status === 'accepted').map(other).map(person).filter(Boolean)
    .sort((a, b) => b.xp - a.xp);
  const incoming = social.rows.filter((r) => r.status === 'pending' && r.addressee === me).map((r) => person(r.requester)).filter(Boolean);
  const outgoing = social.rows.filter((r) => r.status === 'pending' && r.requester === me).map((r) => person(r.addressee)).filter(Boolean);
  const current = open && (social.people[open.user_id] ?? social.recommended.find((p) => p.user_id === open.user_id) ?? open);

  return (
    <>
      <AdminSocialNote />
      {social.error && (
        <section className="panel">
          <p className="error-text" role="alert">{social.error}</p>
          <button className="ghost small" onClick={() => void refreshSocial(state)}><Icon name="rotate-ccw" /> Reintentar</button>
        </section>
      )}
      <MyProfile game={game} />
      <AddByTag game={game} open={setOpen} />

      {incoming.length > 0 && (
        <section className="panel glow-panel" aria-labelledby="inc-h">
          <header className="panel-head"><h3 id="inc-h">Solicitudes recibidas</h3><span className="count mono">{incoming.length}</span></header>
          <ul className="list">
            {incoming.map((p) => (
              <PersonRow key={p.user_id} p={p} onOpen={() => setOpen(p)}>
                <RelationButton game={game} p={p} rel="incoming" />
                <button className="ghost small" onClick={() => void removeRelation(p.user_id, state)}><Icon name="x" /> Rechazar</button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}

      <Leaderboard
        id="lb-friends-h" title="Ranking de amigos" me={me} now={Date.now()} onOpen={setOpen}
        people={[freshMe(me, state, social.me, Date.now()), ...friends]}
        hint={friends.length === 0 ? 'Añade amigos con su tag y competid cada semana por el podio.' : undefined}
      />

      <section className="panel" aria-labelledby="fr-h">
        <header className="panel-head"><h3 id="fr-h">Tus amigos</h3><span className="count mono">{friends.length}</span></header>
        {friends.length === 0
          ? <p className="hint">{social.loading ? 'Cargando…' : 'Aún no tienes amigos aquí. Pásales tu tag o mira los recomendados.'}</p>
          : <ul className="list">{friends.map((p) => <PersonRow key={p.user_id} p={p} onOpen={() => setOpen(p)} />)}</ul>}
        {outgoing.length > 0 && (
          <>
            <p className="eyebrow">Esperando respuesta</p>
            <ul className="list">
              {outgoing.map((p) => <PersonRow key={p.user_id} p={p} onOpen={() => setOpen(p)}><RelationButton game={game} p={p} rel="outgoing" /></PersonRow>)}
            </ul>
          </>
        )}
      </section>

      <section className="panel" aria-labelledby="rec-h">
        <header className="panel-head">
          <div className="with-info">
            <h3 id="rec-h">Recomendados</h3>
            <InfoTip label="Cómo se eligen"><p>Amigos de tus amigos primero, y después héroes de tu nivel.</p></InfoTip>
          </div>
        </header>
        {social.recommended.length === 0
          ? <p className="muted small-text">{social.loading ? 'Cargando…' : 'Nadie que recomendarte todavía.'}</p>
          : (
            <ul className="rec-grid">
              {social.recommended.map((p) => (
                <li key={p.user_id} className="rec-card">
                  <button className="rec-open" onClick={() => setOpen(p)} aria-label={`Ver perfil de ${p.name}`}>
                    <Face p={p} size={84} />
                    <strong>{p.name}</strong>
                    <span className="muted small-text">Nv {p.level} · {p.avatar_name}</span>
                    <span className="muted small-text">{p.mutual ? `${p.mutual} ${p.mutual === 1 ? 'amigo' : 'amigos'} en común` : 'Nivel parecido al tuyo'}</span>
                  </button>
                  <RelationButton game={game} p={p} rel={relationWith(me, p.user_id, social.rows)} />
                </li>
              ))}
            </ul>
          )}
      </section>

      {current && <ProfileDialog game={game} p={current} onClose={() => setOpen(null)} />}
    </>
  );
}

/**
 * Barra de amigos (a la derecha de Social): tu tag, añadir, solicitudes y la lista de amigos a la vista;
 * ranking, recomendados y tu perfil van plegados para no ocupar.
 */
export function FriendsSide({ game }: { game: Game }) {
  const { state } = game;
  const me = useCloud().userId!;
  const social = useSocial();
  const [open, setOpen] = useState<PublicProfile | null>(null);
  useEffect(() => { void refreshSocial(game.state); }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = (r: { requester: string; addressee: string }) => (r.requester === me ? r.addressee : r.requester);
  const person = (id: string) => social.people[id];
  const friends = social.rows.filter((r) => r.status === 'accepted').map(other).map(person).filter(Boolean).sort((a, b) => b.xp - a.xp);
  const incoming = social.rows.filter((r) => r.status === 'pending' && r.addressee === me).map((r) => person(r.requester)).filter(Boolean);
  const outgoing = social.rows.filter((r) => r.status === 'pending' && r.requester === me).map((r) => person(r.addressee)).filter(Boolean);
  const current = open && (social.people[open.user_id] ?? social.recommended.find((p) => p.user_id === open.user_id) ?? open);
  return (
    <>
      {social.error && (
        <section className="panel">
          <p className="error-text" role="alert">{social.error}</p>
          <button className="ghost small" onClick={() => void refreshSocial(state)}><Icon name="rotate-ccw" /> Reintentar</button>
        </section>
      )}
      {incoming.length > 0 && (
        <section className="panel glow-panel side-panel" aria-labelledby="inc-h">
          <header className="panel-head"><h3 id="inc-h">Solicitudes</h3><span className="count mono">{incoming.length}</span></header>
          <ul className="list side-list">
            {incoming.map((p) => (
              <PersonRow size={36} key={p.user_id} p={p} onOpen={() => setOpen(p)}>
                <RelationButton game={game} p={p} rel="incoming" />
                <button className="icon-btn" aria-label={`Rechazar a ${p.name}`} title="Rechazar" onClick={() => void removeRelation(p.user_id, state)}><Icon name="x" /></button>
              </PersonRow>
            ))}
          </ul>
        </section>
      )}
      <section className="panel side-panel" aria-labelledby="fr-h">
        <header className="panel-head"><h3 id="fr-h"><Icon name="nav-amigos" /> Amigos</h3><span className="count mono">{friends.length}</span></header>
        <AddByTag game={game} open={setOpen} bare />
        {friends.length === 0
          ? <p className="hint">{social.loading ? 'Cargando…' : 'Aún no tienes amigos aquí. Pásales tu tag o mira los recomendados.'}</p>
          : <ul className="list side-list">{friends.map((p) => <PersonRow size={36} key={p.user_id} p={p} onOpen={() => setOpen(p)} />)}</ul>}
        {outgoing.length > 0 && (
          <>
            <p className="eyebrow">Esperando respuesta</p>
            <ul className="list side-list">
              {outgoing.map((p) => <PersonRow size={36} key={p.user_id} p={p} onOpen={() => setOpen(p)}><RelationButton game={game} p={p} rel="outgoing" /></PersonRow>)}
            </ul>
          </>
        )}
        <Fold label="Ranking de amigos" icon="trophy" className="side-fold">
          <Leaderboard
            id="lb-friends-h" title="Ranking de amigos" me={me} now={Date.now()} onOpen={setOpen}
            people={[freshMe(me, state, social.me, Date.now()), ...friends]}
            hint={friends.length === 0 ? 'Añade amigos con su tag y competid cada semana por el podio.' : undefined}
          />
        </Fold>
        <Fold label="Recomendados" icon="user-plus" count={social.recommended.length || undefined} className="side-fold" defaultOpen={friends.length < 3}>
          {social.recommended.length === 0
            ? <p className="muted small-text">{social.loading ? 'Cargando…' : 'Nadie que recomendarte todavía.'}</p>
            : (
              <ul className="list side-list">
                {social.recommended.map((p) => (
                  <PersonRow size={36} key={p.user_id} p={p} onOpen={() => setOpen(p)} className=" rec-row">
                    <RelationButton game={game} p={p} rel={relationWith(me, p.user_id, social.rows)} />
                  </PersonRow>
                ))}
              </ul>
            )}
        </Fold>
        <Fold label="Tu perfil e invitar" icon="user" className="side-fold" defaultOpen={friends.length === 0 && !social.loading}>
          <MyProfile game={game} bare />
        </Fold>
      </section>
      {current && <ProfileDialog game={game} p={current} onClose={() => setOpen(null)} />}
    </>
  );
}

export function Friends({ game }: { game: Game }) {
  const userId = useCloud().userId;
  return (
    <div className="screen">
      <h1 className="screen-title">Amigos</h1>
      <RequireAccount feature="tener amigos">
        {userId && <FriendsBody game={game} />}
      </RequireAccount>
    </div>
  );
}
