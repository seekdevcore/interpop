/**
 * Página de perfil do usuário logado.
 *
 * Desenho: Figma "Interpop — Perfil (redesign)", página "2 · Proposta"
 * (frames 3:47 desktop, 3:145 senha aberta, 3:270 mobile).
 *
 * Três blocos, do que os outros veem para o que só o dono vê:
 *   1. Identidade: foto, nome, @, cargo e data de entrada. Escolher uma foto
 *      só mostra a prévia.
 *   2. Perfil público: nome, sobrenome, @usuário e bio.
 *   3. Conta e segurança: e-mail (só leitura; trocar exige confirmação por
 *      e-mail, fora do MVP), senha (POST /auth/me/password/) e a linha da
 *      verificação em duas etapas, que por enquanto só avisa "Em breve"
 *      (ADR-049).
 *
 * "Salvar alterações" fica numa barra depois dos três blocos e manda foto e
 * perfil público num PATCH só em /auth/me/ (multipart quando há foto). Se a
 * foto for recusada, nada é salvo. A senha tem o próprio botão, porque
 * trocar a senha encerra a sessão.
 *
 * Trocar a senha encerra todas as sessões no backend, inclusive esta. A
 * página limpa o usuário no front (endSession) e leva ao login com um aviso.
 */
import { useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  Calendar,
  Camera,
  Info,
  Lock,
  Mail,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { PageLayout } from '../components/layout/PageLayout';
import { Avatar } from '../components/ui/Avatar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { PasswordChecklist } from '../components/ui/PasswordChecklist';
import { RoleBadge } from '../components/ui/RoleBadge';
import { useAuth } from '../contexts/AuthContext';
import { authService, type ApiUser } from '../services/authService';
import { extractApiError } from '../utils/extractApiError';
import { formatDateShort } from '../utils/formatDate';
import { isPasswordStrong } from '../utils/passwordRules';
import './Perfil.css';

const PASSWORD_CHANGED_NOTICE =
  'Senha alterada. Entre de novo com a nova senha.';
// Mesmo limite do backend (apps/users/avatar.py). O servidor reduz a foto
// para 512 px em WebP, então o arquivo guardado fica pequeno.
const AVATAR_MAX_MB = 15;
const AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024;
const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const BIO_MAX = 500;

interface InfoForm {
  username: string;
  first_name: string;
  last_name: string;
  bio: string;
}

type ProfilePayload = Parameters<typeof authService.updateProfile>[0];

type FocusTarget = 'trocarFoto' | 'senhaAtual' | 'alterarSenha';

function saveErrorMessage(err: unknown): string {
  // 413 vem do proxy (Nginx), com corpo em HTML. Sem este caso, o
  // extractApiError mostraria o HTML na tela.
  if ((err as { response?: { status?: number } })?.response?.status === 413) {
    return `A foto passou do limite de envio. O máximo é ${AVATAR_MAX_MB} MB.`;
  }
  return extractApiError(err, 'Não foi possível salvar.');
}

function toInfo(u: ApiUser): InfoForm {
  return {
    username: u.username ?? '',
    first_name: u.first_name,
    last_name: u.last_name,
    bio: u.bio ?? '',
  };
}

function sameInfo(a: InfoForm, b: InfoForm): boolean {
  return (
    a.username === b.username &&
    a.first_name === b.first_name &&
    a.last_name === b.last_name &&
    a.bio === b.bio
  );
}

export function Perfil() {
  const { currentUser, isLoading, endSession } = useAuth();
  // Marca que a sessão acabou pela troca de senha, para o redirecionamento
  // levar o aviso ao login.
  const [sessionEnded, setSessionEnded] = useState(false);

  if (isLoading) {
    return (
      <PageLayout>
        <div className="container-sm perfil-loading">Carregando…</div>
      </PageLayout>
    );
  }
  if (!currentUser) {
    return (
      <Navigate
        to="/login"
        replace
        state={sessionEnded ? { notice: PASSWORD_CHANGED_NOTICE } : undefined}
      />
    );
  }

  return (
    <PageLayout>
      <PerfilConteudo
        key={currentUser.id}
        user={currentUser}
        onPasswordChanged={() => {
          setSessionEnded(true);
          endSession();
        }}
      />
    </PageLayout>
  );
}

interface PerfilConteudoProps {
  user: ApiUser;
  onPasswordChanged: () => void;
}

function PerfilConteudo({ user, onPasswordChanged }: PerfilConteudoProps) {
  const { refreshUser } = useAuth();

  // Foco depois de uma ação que troca os botões de lugar (WCAG 2.4.3).
  const pendingFocus = useRef<FocusTarget | null>(null);
  const trocarFotoRef = useRef<HTMLButtonElement>(null);
  const alterarSenhaRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const el =
      target === 'senhaAtual'
        ? document.getElementById('perfil-pw-current')
        : { trocarFoto: trocarFotoRef, alterarSenha: alterarSenhaRef }[target]
            .current;
    el?.focus();
  });

  // ── Foto (só a prévia; quem envia é o "Salvar alterações") ────────────
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarError, setAvatarError] = useState('');

  useEffect(() => {
    return () => {
      if (avatarPreview.startsWith('blob:')) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  // ── Perfil público ────────────────────────────────────────────────────
  // `saved` é a última versão salva; a diferença para `info` diz se há
  // alteração pendente. Estado inicial vem do usuário (o componente é
  // remontado se o usuário mudar, pela key).
  const [info, setInfo] = useState<InfoForm>(() => toInfo(user));
  const [saved, setSaved] = useState<InfoForm>(() => toInfo(user));
  const dirty = !sameInfo(info, saved);

  // ── Salvar (barra no fim da página) ───────────────────────────────────
  const pendente = dirty || avatarFile !== null;
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  // Com alteração pendente, a barra fica presa ao pé da tela. Depois de
  // salvar ela continua lá, com "Alterações salvas.", até o próximo clique
  // ou tecla. Soltar a barra assim que a API responde tiraria a confirmação
  // da vista e mexeria no layout sem ação do usuário, o que conta no CLS.
  const [holdBar, setHoldBar] = useState(false);
  const barFixa = pendente || saving || holdBar;

  useEffect(() => {
    if (!holdBar) return;
    const release = () => setHoldBar(false);
    const opts = { capture: true } as const;
    document.addEventListener('pointerdown', release, opts);
    document.addEventListener('keydown', release, opts);
    return () => {
      document.removeEventListener('pointerdown', release, opts);
      document.removeEventListener('keydown', release, opts);
    };
  }, [holdBar]);

  function handleAvatarSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Limpa o input para o mesmo arquivo poder ser escolhido de novo.
    e.target.value = '';
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type)) {
      setAvatarError('Escolha uma imagem JPG, PNG ou WebP.');
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setAvatarError(`Imagem grande demais. O máximo é ${AVATAR_MAX_MB} MB.`);
      return;
    }
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
    setAvatarError('');
    setJustSaved(false);
    pendingFocus.current = 'trocarFoto';
  }

  function handleAvatarUndo() {
    setAvatarFile(null);
    setAvatarPreview('');
    setAvatarError('');
    pendingFocus.current = 'trocarFoto';
  }

  function setField(field: keyof InfoForm) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = e.target.value;
      setInfo((f) => ({ ...f, [field]: value }));
      setJustSaved(false);
    };
  }

  // O botão usa aria-disabled em vez de disabled: um botão desabilitado de
  // verdade perde o foco ao salvar (WCAG 2.4.3). Por isso a guarda aqui.
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (saving || !pendente) return;
    const payload: ProfilePayload = {};
    if (dirty) {
      payload.username = info.username.trim();
      payload.first_name = info.first_name.trim();
      payload.last_name = info.last_name.trim();
      payload.bio = info.bio.trim();
    }
    if (avatarFile) payload.avatar = avatarFile;

    setSaving(true);
    setSaveError('');
    try {
      const { data } = await authService.updateProfile(payload);
      const canonical = toInfo(data);
      setInfo(canonical);
      setSaved(canonical);
      // Navbar e cartão passam a usar o nome e a foto novos. A prévia só
      // sai depois, para a foto não voltar à antiga por um instante.
      await refreshUser();
      setAvatarFile(null);
      setAvatarPreview('');
      setJustSaved(true);
      setHoldBar(true);
    } catch (err) {
      setSaveError(saveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const saveStatus = saving
    ? 'Salvando…'
    : pendente
      ? 'Alterações não salvas'
      : justSaved
        ? 'Alterações salvas.'
        : 'Nenhuma alteração para salvar';

  // ── Senha ─────────────────────────────────────────────────────────────
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', next2: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');

  function openPassword() {
    setPwOpen(true);
    pendingFocus.current = 'senhaAtual';
  }

  function closePassword() {
    setPwOpen(false);
    setPwForm({ current: '', next: '', next2: '' });
    setPwError('');
    pendingFocus.current = 'alterarSenha';
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pwSaving) return;
    if (!pwForm.current) {
      setPwError('Digite sua senha atual.');
      return;
    }
    if (!isPasswordStrong(pwForm.next)) {
      setPwError('A nova senha não atende a todos os requisitos.');
      return;
    }
    if (pwForm.next !== pwForm.next2) {
      setPwError('As senhas novas não coincidem.');
      return;
    }
    setPwSaving(true);
    setPwError('');
    try {
      await authService.changePassword(pwForm.current, pwForm.next);
      onPasswordChanged();
    } catch (err) {
      setPwError(extractApiError(err, 'Não foi possível alterar a senha.'));
      setPwSaving(false);
    }
  }

  const fullName = `${user.first_name} ${user.last_name}`.trim();

  return (
    <div className="perfil-page">
      <div className="container-sm">
        <header className="perfil-page__header">
          <h1 className="perfil-page__title">Meu perfil</h1>
          <p className="perfil-page__subtitle">
            Como você aparece no Interpop e como acessa sua conta.
          </p>
        </header>

        {/* ── 1. Identidade ── */}
        <section
          className="perfil-card perfil-identidade"
          aria-labelledby="perfil-nome"
        >
          <Avatar
            src={avatarPreview || user.avatar}
            initial={user.avatar_initial}
            className="perfil-identidade__avatar"
          />

          <div className="perfil-identidade__info">
            <h2 id="perfil-nome" className="perfil-identidade__nome">
              {fullName}
            </h2>
            <p className="perfil-identidade__usuario">@{user.username}</p>
            <div className="perfil-identidade__meta">
              {user.role !== 'user' && <RoleBadge role={user.role} />}
              <span className="perfil-identidade__desde">
                <Calendar size={14} aria-hidden="true" />
                Membro desde {formatDateShort(user.date_joined)}
              </span>
            </div>
          </div>

          <div className="perfil-identidade__foto">
            <input
              ref={avatarInputRef}
              type="file"
              accept={AVATAR_TYPES.join(',')}
              className="perfil-sr-only"
              tabIndex={-1}
              aria-label="Escolher nova foto"
              onChange={handleAvatarSelected}
              // Alguns navegadores devolvem o foco ao input ao fechar a caixa
              // de arquivos. Ele é invisível: o foco vai para o botão.
              onFocus={() => trocarFotoRef.current?.focus()}
            />
            <div className="perfil-identidade__acoes">
              <Button
                ref={trocarFotoRef}
                type="button"
                variant="outline"
                size="sm"
                aria-describedby="perfil-foto-dica"
                disabled={saving}
                onClick={() => avatarInputRef.current?.click()}
              >
                <Camera size={14} aria-hidden="true" />
                Trocar foto
              </Button>
              {avatarFile && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={handleAvatarUndo}
                >
                  <Undo2 size={14} aria-hidden="true" />
                  Desfazer
                </Button>
              )}
            </div>
            <p id="perfil-foto-dica" className="perfil-hint">
              JPG, PNG ou WebP · até {AVATAR_MAX_MB} MB
            </p>
            {/* Sempre no DOM: região viva criada já com texto pode não ser lida. */}
            <p className="perfil-foto-nota" role="status">
              {avatarFile
                ? 'Prévia da nova foto. Salve as alterações no fim da página.'
                : ''}
            </p>
            {avatarError && (
              <p
                className="perfil-feedback perfil-feedback--error"
                role="alert"
              >
                {avatarError}
              </p>
            )}
          </div>
        </section>

        {/* ── 2. Perfil público ── */}
        {/* O botão de enviar fica na barra do fim da página (form="perfil-publico"). */}
        <form
          id="perfil-publico"
          className="perfil-card"
          aria-labelledby="perfil-publico-titulo"
          onSubmit={handleSave}
        >
          <header className="perfil-card__header">
            <h2 id="perfil-publico-titulo">Perfil público</h2>
            <p>Aparece nos seus artigos, comentários e na página de autor.</p>
          </header>

          <div className="perfil-card__body">
            <div className="perfil-grid">
              <Input
                id="perfil-first-name"
                label="Nome"
                value={info.first_name}
                onChange={setField('first_name')}
                autoComplete="given-name"
                required
              />
              <Input
                id="perfil-last-name"
                label="Sobrenome"
                value={info.last_name}
                onChange={setField('last_name')}
                autoComplete="family-name"
                required
              />
            </div>

            <div className="input-field">
              <label htmlFor="perfil-username" className="input-label">
                Nome de usuário
              </label>
              <div className="perfil-prefixed">
                <span className="perfil-prefixed__prefix" aria-hidden="true">
                  @
                </span>
                <input
                  id="perfil-username"
                  className="input-control perfil-prefixed__control"
                  value={info.username}
                  onChange={setField('username')}
                  autoComplete="username"
                  aria-describedby="perfil-username-dica"
                  required
                />
              </div>
              <p id="perfil-username-dica" className="perfil-hint">
                Único no Interpop. Aparece abaixo do seu nome em comentários e
                artigos.
              </p>
            </div>

            <div className="input-field">
              <label htmlFor="perfil-bio" className="input-label">
                Bio <span className="perfil-optional">(opcional)</span>
              </label>
              <textarea
                id="perfil-bio"
                className="input-control perfil-textarea"
                rows={4}
                maxLength={BIO_MAX}
                value={info.bio}
                onChange={setField('bio')}
                aria-describedby="perfil-bio-contador"
                placeholder="Conte em poucas linhas o que você gosta de ler."
              />
              <p
                id="perfil-bio-contador"
                className="perfil-hint perfil-hint--end"
              >
                {info.bio.length} / {BIO_MAX}
              </p>
            </div>
          </div>
        </form>

        {/* ── 3. Conta e segurança ── */}
        <section className="perfil-card" aria-labelledby="perfil-conta-titulo">
          <header className="perfil-card__header">
            <h2 id="perfil-conta-titulo">Conta e segurança</h2>
            <p>Dados de acesso. Ninguém mais vê estas informações.</p>
          </header>

          <div className="perfil-card__body perfil-conta">
            <div className="perfil-conta__row">
              <span className="perfil-conta__tile" aria-hidden="true">
                <Mail size={18} />
              </span>
              <div className="perfil-conta__text">
                <h3 className="perfil-conta__label">E-mail</h3>
                <p className="perfil-conta__value">{user.email}</p>
              </div>
              <p className="perfil-conta__aside">
                Para trocar, fale com o suporte
              </p>
            </div>

            <div className="perfil-conta__row perfil-conta__row--senha">
              <span className="perfil-conta__tile" aria-hidden="true">
                <Lock size={18} />
              </span>
              <div className="perfil-conta__text">
                <h3 className="perfil-conta__label">Senha</h3>
                <p className="perfil-conta__value">
                  Use uma senha forte, que você não usa em outros sites.
                </p>
              </div>
              {!pwOpen && (
                <Button
                  ref={alterarSenhaRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="perfil-conta__trigger"
                  onClick={openPassword}
                >
                  Alterar senha
                </Button>
              )}
            </div>

            {pwOpen && (
              <form
                className="perfil-senha"
                aria-label="Alterar senha"
                onSubmit={handleChangePassword}
                noValidate
              >
                <Input
                  id="perfil-pw-current"
                  label="Senha atual"
                  type="password"
                  value={pwForm.current}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, current: e.target.value }))
                  }
                  autoComplete="current-password"
                  required
                />
                <div className="perfil-senha__nova">
                  <Input
                    id="perfil-pw-new"
                    label="Nova senha"
                    type="password"
                    value={pwForm.next}
                    onChange={(e) =>
                      setPwForm((f) => ({ ...f, next: e.target.value }))
                    }
                    autoComplete="new-password"
                    required
                  />
                  <PasswordChecklist value={pwForm.next} />
                </div>
                <Input
                  id="perfil-pw-new2"
                  label="Confirmar nova senha"
                  type="password"
                  value={pwForm.next2}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, next2: e.target.value }))
                  }
                  autoComplete="new-password"
                  required
                />

                <p className="perfil-callout">
                  <Info size={16} aria-hidden="true" />
                  Ao salvar, você sai de todos os aparelhos, inclusive deste, e
                  entra de novo com a nova senha.
                </p>

                {pwError && (
                  <p
                    className="perfil-feedback perfil-feedback--error"
                    role="alert"
                  >
                    {pwError}
                  </p>
                )}

                <div className="perfil-senha__acoes">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={pwSaving}
                    onClick={closePassword}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={pwSaving}>
                    {pwSaving ? 'Salvando…' : 'Salvar nova senha'}
                  </Button>
                </div>
              </form>
            )}

            {/* 2FA ainda não existe (ADR-049, proposto). A linha só reserva o
                lugar: diz "Desativada" e "Em breve", e o botão não faz nada.
                A Fatia B do ADR liga o botão ao cadastro do app autenticador. */}
            <div className="perfil-conta__row">
              <span className="perfil-conta__tile" aria-hidden="true">
                <ShieldCheck size={18} />
              </span>
              <div className="perfil-conta__text">
                <h3 className="perfil-conta__label">
                  Verificação em duas etapas
                </h3>
                <p className="perfil-conta__value">Desativada</p>
                <p id="perfil-2fa-dica" className="perfil-conta__dica">
                  Em breve: além da senha, o login vai pedir um código do app
                  autenticador.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="perfil-conta__trigger"
                aria-disabled="true"
                aria-describedby="perfil-2fa-dica"
              >
                Ativar
              </Button>
            </div>
          </div>
        </section>

        {/* ── Salvar: foto e perfil público, num envio só ── */}
        <div
          className={[
            'perfil-salvar',
            barFixa && 'perfil-salvar--fixa',
            pendente && 'perfil-salvar--pendente',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {saveError && (
            <p
              className="perfil-feedback perfil-feedback--error perfil-salvar__erro"
              role="alert"
            >
              {saveError}
            </p>
          )}
          <p
            id="perfil-salvar-status"
            className="perfil-salvar__status"
            role="status"
          >
            {saveStatus}
          </p>
          <Button
            type="submit"
            form="perfil-publico"
            aria-disabled={!pendente || saving}
            aria-describedby="perfil-salvar-status"
          >
            Salvar alterações
          </Button>
        </div>
      </div>
    </div>
  );
}
