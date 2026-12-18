export type ResolvedLanguage = 'en' | 'de' | 'es' | 'fr' | 'it' | 'pt';
export type AppLanguage = 'auto' | ResolvedLanguage;

export const LANGUAGE_OPTIONS: Array<{ value: AppLanguage; label: string }> = [
  { value: 'auto', label: 'System default' },
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'it', label: 'Italiano' },
  { value: 'pt', label: 'Português' },
];

const SUPPORTED = new Set<string>(['en', 'de', 'es', 'fr', 'it', 'pt']);

export function resolveLanguage(
  pref: AppLanguage | undefined,
  browserLang?: string,
): ResolvedLanguage {
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('lang')?.toLowerCase().slice(0, 2);
    if (q && SUPPORTED.has(q)) return q as ResolvedLanguage;
  }
  if (pref && pref !== 'auto' && SUPPORTED.has(pref)) {
    return pref;
  }
  const raw =
    browserLang ||
    (typeof navigator !== 'undefined' ? navigator.language || navigator.languages?.[0] : '') ||
    'en';
  const code = raw.toLowerCase().slice(0, 2);
  if (SUPPORTED.has(code)) return code as ResolvedLanguage;
  return 'en';
}

const en = {
  // Main nav
  'nav.main': 'Main',
  'nav.friends': 'Friends',
  'nav.dms': 'DMs',
  'nav.rules': 'Rules',
  'nav.calendar': 'Calendar',
  'nav.updates': 'Updates',
  'nav.status': 'Status',
  'nav.games': 'Games',
  'nav.lobbies': 'Lobbies',
  'nav.saves': 'Saves',
  'nav.rewards': 'Rewards',
  'nav.more': 'Menu',
  'nav.jumpTo': 'Jump to...',

  // Categories
  'cat.community': 'Community',
  'cat.games': 'Games',
  'cat.platforms': 'Platforms',
  'cat.voice': 'Voice channels',
  'cat.troubleshooting': 'Troubleshooting',
  'cat.development': 'Development',
  'cat.staff': 'Staff',

  // Sidebar items & empty states
  'sidebar.voiceLobby': 'Voice lobby',
  'sidebar.privateTickets': 'Private support tickets',
  'sidebar.noGames': 'No games pinned',
  'sidebar.noPlatforms': 'No platforms pinned',
  'sidebar.addGames': 'Add game communities',
  'sidebar.addPlatforms': 'Add platforms',
  'sidebar.suggestions': 'Suggestions',
  'sidebar.bugReports': 'Bug reports',
  'sidebar.supportTickets': 'Support tickets',
  'sidebar.guides': 'Video guides',

  // Staff items
  'staff.chat': 'chat',
  'staff.tickets': 'Tickets',
  'staff.alerts': 'Alerts',
  'staff.logs': 'Activity logs',
  'staff.moderation': 'Moderation',
  'staff.roles': 'Roles & permissions',

  // Presence
  'presence.online': 'Online',
  'presence.away': 'Away',
  'presence.awayAuto': 'Away (auto)',
  'presence.dnd': 'Do not disturb',
  'presence.invisible': 'Invisible',
  'presence.signOut': 'Sign out',

  // Header & chrome
  'header.mentions': 'Mentions',
  'header.members': 'Members',
  'header.preferences': 'Preferences',
  'header.collapseNav': 'Collapse navigation',
  'header.expandNav': 'Expand navigation',
  'header.toggleMembers': 'Toggle members',

  // Auth
  'auth.subtitle': 'Sign in to your account',
  'auth.emailLabel': 'Email or handle',
  'auth.passwordLabel': 'Password',
  'auth.keepSignedIn': 'Keep me signed in',
  'auth.forgotPassword': 'Forgot password?',
  'auth.signIn': 'Sign in',
  'auth.noAccount': 'No account yet?',
  'auth.createAccount': 'Create account',
  'auth.twoFactor': 'Two-factor authentication',

  // Preferences
  'prefs.title': 'Preferences',
  'prefs.language': 'Language',
  'prefs.languageHelp': 'Choose your interface language or follow your system locale.',
} as const;

export type TranslationKey = keyof typeof en;
type TranslationTable = Record<TranslationKey, string>;

const de: TranslationTable = {
  'nav.main': 'Start',
  'nav.friends': 'Freunde',
  'nav.dms': 'Direktnachrichten',
  'nav.rules': 'Regeln',
  'nav.calendar': 'Kalender',
  'nav.updates': 'Updates',
  'nav.status': 'Status',
  'nav.games': 'Spiele',
  'nav.lobbies': 'Lobbys',
  'nav.saves': 'Spielstände',
  'nav.rewards': 'Belohnungen',
  'nav.more': 'Menü',
  'nav.jumpTo': 'Springen zu...',

  'cat.community': 'Community',
  'cat.games': 'Spiele',
  'cat.platforms': 'Plattformen',
  'cat.voice': 'Sprachkanäle',
  'cat.troubleshooting': 'Hilfe & Support',
  'cat.development': 'Entwicklung',
  'cat.staff': 'Team',

  'sidebar.voiceLobby': 'Sprachlobby',
  'sidebar.privateTickets': 'Private Support-Tickets',
  'sidebar.noGames': 'Keine Spiele angepinnt',
  'sidebar.noPlatforms': 'Keine Plattformen angepinnt',
  'sidebar.addGames': 'Spiel-Communitys hinzufügen',
  'sidebar.addPlatforms': 'Plattformen hinzufügen',
  'sidebar.suggestions': 'Vorschläge',
  'sidebar.bugReports': 'Fehlerberichte',
  'sidebar.supportTickets': 'Support-Tickets',
  'sidebar.guides': 'Video-Guides',

  'staff.chat': 'chat',
  'staff.tickets': 'Tickets',
  'staff.alerts': 'Warnungen',
  'staff.logs': 'Aktivitätsprotokolle',
  'staff.moderation': 'Moderation',
  'staff.roles': 'Rollen & Rechte',

  'presence.online': 'Online',
  'presence.away': 'Abwesend',
  'presence.awayAuto': 'Abwesend (auto)',
  'presence.dnd': 'Nicht stören',
  'presence.invisible': 'Unsichtbar',
  'presence.signOut': 'Abmelden',

  'header.mentions': 'Erwähnungen',
  'header.members': 'Mitglieder',
  'header.preferences': 'Einstellungen',
  'header.collapseNav': 'Navigation einklappen',
  'header.expandNav': 'Navigation ausklappen',
  'header.toggleMembers': 'Mitglieder umschalten',

  'auth.subtitle': 'Bei deinem Konto anmelden',
  'auth.emailLabel': 'E-Mail oder Benutzername',
  'auth.passwordLabel': 'Passwort',
  'auth.keepSignedIn': 'Angemeldet bleiben',
  'auth.forgotPassword': 'Passwort vergessen?',
  'auth.signIn': 'Anmelden',
  'auth.noAccount': 'Noch kein Konto?',
  'auth.createAccount': 'Konto erstellen',
  'auth.twoFactor': 'Zwei-Faktor-Authentifizierung',

  'prefs.title': 'Einstellungen',
  'prefs.language': 'Sprache',
  'prefs.languageHelp': 'Wähle die Sprache der Oberfläche oder übernimm die Systemsprache.',
};

const es: TranslationTable = {
  'nav.main': 'Principal',
  'nav.friends': 'Amigos',
  'nav.dms': 'Mensajes',
  'nav.rules': 'Reglas',
  'nav.calendar': 'Calendario',
  'nav.updates': 'Novedades',
  'nav.status': 'Estado',
  'nav.games': 'Juegos',
  'nav.lobbies': 'Salas',
  'nav.saves': 'Partidas',
  'nav.rewards': 'Recompensas',
  'nav.more': 'Menú',
  'nav.jumpTo': 'Ir a...',

  'cat.community': 'Comunidad',
  'cat.games': 'Juegos',
  'cat.platforms': 'Plataformas',
  'cat.voice': 'Canales de voz',
  'cat.troubleshooting': 'Soporte',
  'cat.development': 'Desarrollo',
  'cat.staff': 'Equipo',

  'sidebar.voiceLobby': 'Sala de voz',
  'sidebar.privateTickets': 'Tickets privados',
  'sidebar.noGames': 'Sin juegos fijados',
  'sidebar.noPlatforms': 'Sin plataformas fijadas',
  'sidebar.addGames': 'Añadir comunidades de juegos',
  'sidebar.addPlatforms': 'Añadir plataformas',
  'sidebar.suggestions': 'Sugerencias',
  'sidebar.bugReports': 'Reportes de errores',
  'sidebar.supportTickets': 'Tickets de soporte',
  'sidebar.guides': 'Videoguías',

  'staff.chat': 'chat',
  'staff.tickets': 'Tickets',
  'staff.alerts': 'Alertas',
  'staff.logs': 'Registros',
  'staff.moderation': 'Moderación',
  'staff.roles': 'Roles y permisos',

  'presence.online': 'En línea',
  'presence.away': 'Ausente',
  'presence.awayAuto': 'Ausente (auto)',
  'presence.dnd': 'No molestar',
  'presence.invisible': 'Invisible',
  'presence.signOut': 'Cerrar sesión',

  'header.mentions': 'Menciones',
  'header.members': 'Miembros',
  'header.preferences': 'Preferencias',
  'header.collapseNav': 'Contraer navegación',
  'header.expandNav': 'Expandir navegación',
  'header.toggleMembers': 'Mostrar miembros',

  'auth.subtitle': 'Inicia sesión en tu cuenta',
  'auth.emailLabel': 'Correo o usuario',
  'auth.passwordLabel': 'Contraseña',
  'auth.keepSignedIn': 'Mantener sesión iniciada',
  'auth.forgotPassword': '¿Olvidaste tu contraseña?',
  'auth.signIn': 'Iniciar sesión',
  'auth.noAccount': '¿Aún no tienes cuenta?',
  'auth.createAccount': 'Crear cuenta',
  'auth.twoFactor': 'Verificación en dos pasos',

  'prefs.title': 'Preferencias',
  'prefs.language': 'Idioma',
  'prefs.languageHelp': 'Elige el idioma de la aplicación o sigue el idioma del sistema.',
};

const fr: TranslationTable = {
  'nav.main': 'Principal',
  'nav.friends': 'Amis',
  'nav.dms': 'Messages',
  'nav.rules': 'Règles',
  'nav.calendar': 'Calendrier',
  'nav.updates': 'Actualités',
  'nav.status': 'Statut',
  'nav.games': 'Jeux',
  'nav.lobbies': 'Salons',
  'nav.saves': 'Sauvegardes',
  'nav.rewards': 'Récompenses',
  'nav.more': 'Menu',
  'nav.jumpTo': 'Aller à...',

  'cat.community': 'Communauté',
  'cat.games': 'Jeux',
  'cat.platforms': 'Plateformes',
  'cat.voice': 'Salons vocaux',
  'cat.troubleshooting': 'Assistance',
  'cat.development': 'Développement',
  'cat.staff': 'Équipe',

  'sidebar.voiceLobby': 'Salon vocal',
  'sidebar.privateTickets': 'Tickets privés',
  'sidebar.noGames': 'Aucun jeu épinglé',
  'sidebar.noPlatforms': 'Aucune plateforme épinglée',
  'sidebar.addGames': 'Ajouter des communautés de jeux',
  'sidebar.addPlatforms': 'Ajouter des plateformes',
  'sidebar.suggestions': 'Suggestions',
  'sidebar.bugReports': 'Rapports de bugs',
  'sidebar.supportTickets': 'Tickets de support',
  'sidebar.guides': 'Guides vidéo',

  'staff.chat': 'chat',
  'staff.tickets': 'Tickets',
  'staff.alerts': 'Alertes',
  'staff.logs': 'Journaux',
  'staff.moderation': 'Modération',
  'staff.roles': 'Rôles et permissions',

  'presence.online': 'En ligne',
  'presence.away': 'Absent',
  'presence.awayAuto': 'Absent (auto)',
  'presence.dnd': 'Ne pas déranger',
  'presence.invisible': 'Invisible',
  'presence.signOut': 'Se déconnecter',

  'header.mentions': 'Mentions',
  'header.members': 'Membres',
  'header.preferences': 'Préférences',
  'header.collapseNav': 'Réduire la navigation',
  'header.expandNav': 'Développer la navigation',
  'header.toggleMembers': 'Afficher les membres',

  'auth.subtitle': 'Connectez-vous à votre compte',
  'auth.emailLabel': 'E-mail ou identifiant',
  'auth.passwordLabel': 'Mot de passe',
  'auth.keepSignedIn': 'Rester connecté',
  'auth.forgotPassword': 'Mot de passe oublié ?',
  'auth.signIn': 'Se connecter',
  'auth.noAccount': 'Pas encore de compte ?',
  'auth.createAccount': 'Créer un compte',
  'auth.twoFactor': 'Authentification à deux facteurs',

  'prefs.title': 'Préférences',
  'prefs.language': 'Langue',
  'prefs.languageHelp': 'Choisissez la langue de l’interface ou suivez celle du système.',
};

const it: TranslationTable = {
  'nav.main': 'Principale',
  'nav.friends': 'Amici',
  'nav.dms': 'Messaggi',
  'nav.rules': 'Regole',
  'nav.calendar': 'Calendario',
  'nav.updates': 'Aggiornamenti',
  'nav.status': 'Stato',
  'nav.games': 'Giochi',
  'nav.lobbies': 'Lobby',
  'nav.saves': 'Salvataggi',
  'nav.rewards': 'Ricompense',
  'nav.more': 'Menu',
  'nav.jumpTo': 'Vai a...',

  'cat.community': 'Community',
  'cat.games': 'Giochi',
  'cat.platforms': 'Piattaforme',
  'cat.voice': 'Canali vocali',
  'cat.troubleshooting': 'Supporto',
  'cat.development': 'Sviluppo',
  'cat.staff': 'Staff',

  'sidebar.voiceLobby': 'Lobby vocale',
  'sidebar.privateTickets': 'Ticket privati',
  'sidebar.noGames': 'Nessun gioco fissato',
  'sidebar.noPlatforms': 'Nessuna piattaforma fissata',
  'sidebar.addGames': 'Aggiungi community di giochi',
  'sidebar.addPlatforms': 'Aggiungi piattaforme',
  'sidebar.suggestions': 'Suggerimenti',
  'sidebar.bugReports': 'Segnalazioni bug',
  'sidebar.supportTickets': 'Ticket di supporto',
  'sidebar.guides': 'Guide video',

  'staff.chat': 'chat',
  'staff.tickets': 'Ticket',
  'staff.alerts': 'Avvisi',
  'staff.logs': 'Registri attività',
  'staff.moderation': 'Moderazione',
  'staff.roles': 'Ruoli e permessi',

  'presence.online': 'Online',
  'presence.away': 'Assente',
  'presence.awayAuto': 'Assente (auto)',
  'presence.dnd': 'Non disturbare',
  'presence.invisible': 'Invisibile',
  'presence.signOut': 'Disconnetti',

  'header.mentions': 'Menzioni',
  'header.members': 'Membri',
  'header.preferences': 'Preferenze',
  'header.collapseNav': 'Comprimi navigazione',
  'header.expandNav': 'Espandi navigazione',
  'header.toggleMembers': 'Mostra membri',

  'auth.subtitle': 'Accedi al tuo account',
  'auth.emailLabel': 'Email o handle',
  'auth.passwordLabel': 'Password',
  'auth.keepSignedIn': 'Resta connesso',
  'auth.forgotPassword': 'Password dimenticata?',
  'auth.signIn': 'Accedi',
  'auth.noAccount': 'Non hai un account?',
  'auth.createAccount': 'Crea account',
  'auth.twoFactor': 'Autenticazione a due fattori',

  'prefs.title': 'Preferenze',
  'prefs.language': 'Lingua',
  'prefs.languageHelp': 'Scegli la lingua dell’interfaccia o usa quella di sistema.',
};

const pt: TranslationTable = {
  'nav.main': 'Principal',
  'nav.friends': 'Amigos',
  'nav.dms': 'DMs',
  'nav.rules': 'Regras',
  'nav.calendar': 'Calendário',
  'nav.updates': 'Novidades',
  'nav.status': 'Status',
  'nav.games': 'Jogos',
  'nav.lobbies': 'Salas',
  'nav.saves': 'Saves',
  'nav.rewards': 'Recompensas',
  'nav.more': 'Menú',
  'nav.jumpTo': 'Ir para...',

  'cat.community': 'Comunidade',
  'cat.games': 'Jogos',
  'cat.platforms': 'Plataformas',
  'cat.voice': 'Canais de voz',
  'cat.troubleshooting': 'Suporte',
  'cat.development': 'Desenvolvimento',
  'cat.staff': 'Equipe',

  'sidebar.voiceLobby': 'Sala de voz',
  'sidebar.privateTickets': 'Tickets privados',
  'sidebar.noGames': 'Nenhum jogo fixado',
  'sidebar.noPlatforms': 'Nenhuma plataforma fixada',
  'sidebar.addGames': 'Adicionar comunidades de jogos',
  'sidebar.addPlatforms': 'Adicionar plataformas',
  'sidebar.suggestions': 'Sugestões',
  'sidebar.bugReports': 'Relatos de bugs',
  'sidebar.supportTickets': 'Tickets de suporte',
  'sidebar.guides': 'Guias em vídeo',

  'staff.chat': 'chat',
  'staff.tickets': 'Tickets',
  'staff.alerts': 'Alertas',
  'staff.logs': 'Registros',
  'staff.moderation': 'Moderação',
  'staff.roles': 'Cargos e permissões',

  'presence.online': 'Online',
  'presence.away': 'Ausente',
  'presence.awayAuto': 'Ausente (auto)',
  'presence.dnd': 'Não perturbe',
  'presence.invisible': 'Invisível',
  'presence.signOut': 'Sair',

  'header.mentions': 'Menções',
  'header.members': 'Membros',
  'header.preferences': 'Preferências',
  'header.collapseNav': 'Recolher navegação',
  'header.expandNav': 'Expandir navegação',
  'header.toggleMembers': 'Mostrar membros',

  'auth.subtitle': 'Entre na sua conta',
  'auth.emailLabel': 'E-mail ou usuário',
  'auth.passwordLabel': 'Senha',
  'auth.keepSignedIn': 'Manter conectado',
  'auth.forgotPassword': 'Esqueceu a senha?',
  'auth.signIn': 'Entrar',
  'auth.noAccount': 'Ainda não tem conta?',
  'auth.createAccount': 'Criar conta',
  'auth.twoFactor': 'Autenticação em dois fatores',

  'prefs.title': 'Preferências',
  'prefs.language': 'Idioma',
  'prefs.languageHelp': 'Escolha o idioma da interface ou siga o idioma do sistema.',
};

export const TRANSLATIONS: Record<ResolvedLanguage, TranslationTable> = {
  en,
  de,
  es,
  fr,
  it,
  pt,
};

export function translate(lang: ResolvedLanguage, key: TranslationKey): string {
  return TRANSLATIONS[lang]?.[key] ?? en[key];
}
