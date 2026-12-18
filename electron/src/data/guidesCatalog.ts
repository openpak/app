// Generated from OpenPak video guide manifest (15 guides x 10 Community languages).
// Media files are served from https://openpak.org/media/guides/ (configured via WEBSITE_GUIDES_DIR).

export type GuideLang = 'en' | 'es' | 'pt' | 'de' | 'fr' | 'it' | 'ja' | 'ko' | 'pl' | 'nl';
export type GuideCategory = 'setup' | 'errors' | 'advanced' | 'community';

export interface GuideLanguageMeta {
  code: GuideLang;
  short: string;
  label: string;
  supportChannel: string;
}

export interface GuideEntry {
  slug: string;
  number: string;
  category: GuideCategory;
  tags: string[];
  titles: Record<GuideLang, string>;
  durations: Record<GuideLang, number>;
}

export const GUIDE_LANGUAGES: GuideLanguageMeta[] = [
  { code: 'en', short: 'EN', label: 'English', supportChannel: 'help' },
  { code: 'es', short: 'ES', label: 'Español', supportChannel: 'ayuda' },
  { code: 'pt', short: 'PT', label: 'Português', supportChannel: 'ajuda' },
  { code: 'de', short: 'DE', label: 'Deutsch', supportChannel: 'hilfe' },
  { code: 'fr', short: 'FR', label: 'Français', supportChannel: 'aide' },
  { code: 'it', short: 'IT', label: 'Italiano', supportChannel: 'aiuto' },
  { code: 'ja', short: 'JA', label: '日本語', supportChannel: 'ヘルプ' },
  { code: 'ko', short: 'KO', label: '한국어', supportChannel: '도움말' },
  { code: 'pl', short: 'PL', label: 'Polski', supportChannel: 'pomoc' },
  { code: 'nl', short: 'NL', label: 'Nederlands', supportChannel: 'hulp' },
];

export const GUIDE_LANG_SET = new Set<string>(GUIDE_LANGUAGES.map((l) => l.code));

export function resolveGuideLang(appLang: string, browserLang?: string): GuideLang {
  const b = (browserLang || (typeof navigator !== 'undefined' ? navigator.language || '' : ''))
    .toLowerCase()
    .slice(0, 2);
  // App UI only ships 6 locales; prefer JA/KO/PL/NL from browser if app UI fell back to EN.
  if (appLang === 'en' && GUIDE_LANG_SET.has(b) && !['en', 'es', 'pt', 'de', 'fr', 'it'].includes(b)) {
    return b as GuideLang;
  }
  if (GUIDE_LANG_SET.has(appLang)) return appLang as GuideLang;
  if (GUIDE_LANG_SET.has(b)) return b as GuideLang;
  return 'en';
}

export const GUIDES_CATALOG: GuideEntry[] = [
  {
    "slug": "01-install-switch-patcher",
    "number": "01",
    "category": "setup",
    "tags": [
      "install",
      "boot",
      "zip",
      "nsp",
      "more configs",
      "dbi",
      "tinfoil",
      "goldleaf",
      "album",
      "homebrew"
    ],
    "titles": {
      "en": "Install OpenPak Switch Patcher (First-Time Setup)",
      "es": "Instalar OpenPak Switch Patcher (Primera vez)",
      "pt": "Instalar o OpenPak Switch Patcher (Primeira vez)",
      "de": "OpenPak Switch Patcher installieren (Ersteinrichtung)",
      "fr": "Installer OpenPak Switch Patcher (Première fois)",
      "it": "Installare OpenPak Switch Patcher (Prima volta)",
      "ja": "OpenPak Switch Patcher の導入（初回セットアップ）",
      "ko": "OpenPak Switch Patcher 설치 (최초 설정)",
      "pl": "Instalacja OpenPak Switch Patcher (pierwsza konfiguracja)",
      "nl": "OpenPak Switch Patcher installeren (eerste installatie)"
    },
    "durations": {
      "en": 59,
      "es": 59,
      "pt": 59,
      "de": 47,
      "fr": 46,
      "it": 49,
      "ja": 41,
      "ko": 35,
      "pl": 44,
      "nl": 43
    }
  },
  {
    "slug": "02-update-firmware-atmosphere",
    "number": "02",
    "category": "setup",
    "tags": [
      "update",
      "firmware",
      "22.5.0",
      "23.0.0",
      "23.0.1",
      "23.5.0",
      "23.6.0",
      "atmosphere",
      "hekate",
      "daybreak",
      "openpak_ksp"
    ],
    "titles": {
      "en": "Safely Update Firmware & Atmosphère (22.5.0 → 23.x)",
      "es": "Actualizar firmware y Atmosphère sin errores (22.5.0 → 23.x)",
      "pt": "Atualizar firmware e Atmosphère com segurança (22.5.0 → 23.x)",
      "de": "Firmware & Atmosphère sicher updaten (22.5.0 → 23.x)",
      "fr": "Mettre à jour firmware et Atmosphère sans erreur (22.5.0 → 23.x)",
      "it": "Aggiornare firmware e Atmosphère in sicurezza (22.5.0 → 23.x)",
      "ja": "ファームウェアとAtmosphèreの安全な更新手順 (22.5.0 → 23.x)",
      "ko": "펌웨어 및 Atmosphère 안전 업데이트 (22.5.0 → 23.x)",
      "pl": "Bezpieczna aktualizacja firmware i Atmosphère (22.5.0 → 23.x)",
      "nl": "Firmware & Atmosphère veilig updaten (22.5.0 → 23.x)"
    },
    "durations": {
      "en": 59,
      "es": 59,
      "pt": 59,
      "de": 48,
      "fr": 45,
      "it": 44,
      "ja": 43,
      "ko": 36,
      "pl": 45,
      "nl": 44
    }
  },
  {
    "slug": "03-fix-unknown-package3",
    "number": "03",
    "category": "errors",
    "tags": [
      "package3",
      "unknown",
      "official atmosphere",
      "cnx",
      "hats",
      "kefir",
      "fusee",
      "fusee.bin",
      "fss0",
      "pkg3",
      "hekate_ipl.ini"
    ],
    "titles": {
      "en": "Fix “Unknown package3” / Official Atmosphère (CNX, HATS, Kefir)",
      "es": "Solucionar “Unknown package3” / Atmosphère oficial (CNX, HATS, Kefir)",
      "pt": "Corrigir “Unknown package3” / Atmosphère oficial (CNX, HATS, Kefir)",
      "de": "„Unknown package3“ / Offizielles Atmosphère beheben (CNX, HATS, Kefir)",
      "fr": "Corriger « Unknown package3 » / Atmosphère officiel (CNX, HATS, Kefir)",
      "it": "Risolvere “Unknown package3” / Atmosphère ufficiale (CNX, HATS, Kefir)",
      "ja": "「Unknown package3」/ 公式Atmosphère エラー対処（CNX, HATS, Kefir）",
      "ko": "“Unknown package3” / 공식 Atmosphère 오류 해결 (CNX, HATS, Kefir)",
      "pl": "Naprawa „Unknown package3” / Oficjalne Atmosphère (CNX, HATS, Kefir)",
      "nl": "“Unknown package3” / Officiële Atmosphère oplossen (CNX, HATS, Kefir)"
    },
    "durations": {
      "en": 59,
      "es": 59,
      "pt": 59,
      "de": 48,
      "fr": 51,
      "it": 52,
      "ja": 40,
      "ko": 36,
      "pl": 47,
      "nl": 43
    }
  },
  {
    "slug": "04-fix-2123-0011",
    "number": "04",
    "category": "errors",
    "tags": [
      "2123-0011",
      "prodinfo",
      "exosphere",
      "incognito",
      "blank_prodinfo",
      "serial",
      "certificate",
      "ssl_mitm"
    ],
    "titles": {
      "en": "Fix Error 2123-0011 (Blanked PRODINFO / Exosphère)",
      "es": "Solucionar error 2123-0011 (PRODINFO / Exosphère)",
      "pt": "Corrigir erro 2123-0011 (PRODINFO / Exosphère)",
      "de": "Fehler 2123-0011 beheben (PRODINFO / Exosphère)",
      "fr": "Corriger l’erreur 2123-0011 (PRODINFO / Exosphère)",
      "it": "Risolvere l’errore 2123-0011 (PRODINFO / Exosphère)",
      "ja": "エラー 2123-0011 の対処法（PRODINFO 無効化 / Exosphère）",
      "ko": "오류 2123-0011 해결 (PRODINFO 숨김 / Exosphère)",
      "pl": "Naprawa błędu 2123-0011 (ukryte PRODINFO / Exosphère)",
      "nl": "Fout 2123-0011 oplossen (verborgen PRODINFO / Exosphère)"
    },
    "durations": {
      "en": 57,
      "es": 55,
      "pt": 54,
      "de": 43,
      "fr": 43,
      "it": 46,
      "ja": 43,
      "ko": 38,
      "pl": 43,
      "nl": 43
    }
  },
  {
    "slug": "05-link-account-2810-1224",
    "number": "05",
    "category": "setup",
    "tags": [
      "link",
      "account",
      "qr",
      "pin",
      "linkalho",
      "2810-1224",
      "2123-0308",
      "clock",
      "time",
      "switchtime",
      "ntp"
    ],
    "titles": {
      "en": "Link Your OpenPak Account (+ Fix 2810-1224)",
      "es": "Vincula tu cuenta OpenPak (+ Error 2810-1224)",
      "pt": "Vincule sua conta OpenPak (+ Erro 2810-1224)",
      "de": "OpenPak-Konto verknüpfen (+ Fehler 2810-1224)",
      "fr": "Lier ton compte OpenPak (+ Erreur 2810-1224)",
      "it": "Collegare l’account OpenPak (+ Errore 2810-1224)",
      "ja": "OpenPak アカウントの連携手順（＋エラー 2810-1224 対処）",
      "ko": "OpenPak 계정 연동 (+ 오류 2810-1224 해결)",
      "pl": "Łączenie konta OpenPak (+ naprawa 2810-1224)",
      "nl": "Je OpenPak-account koppelen (+ fout 2810-1224 oplossen)"
    },
    "durations": {
      "en": 59,
      "es": 59,
      "pt": 59,
      "de": 44,
      "fr": 45,
      "it": 50,
      "ja": 42,
      "ko": 37,
      "pl": 50,
      "nl": 46
    }
  },
  {
    "slug": "06-fix-boot-config-changed",
    "number": "06",
    "category": "errors",
    "tags": [
      "boot configuration changed",
      "existing file preserved",
      "hekate conflict",
      "boot.original",
      "boot.managed",
      "boot.absent",
      "hekate_ipl.ini"
    ],
    "titles": {
      "en": "Fix “Boot configuration changed” / “Hekate conflict”",
      "es": "Solucionar “Boot configuration changed” / “Hekate conflict”",
      "pt": "Corrigir “Boot configuration changed” / “Hekate conflict”",
      "de": "“Boot configuration changed” / “Hekate conflict” beheben",
      "fr": "Corriger « Boot configuration changed » / « Hekate conflict »",
      "it": "Risolvere “Boot configuration changed” / “Hekate conflict”",
      "ja": "「Boot configuration changed」/「Hekate conflict」の修正",
      "ko": "“Boot configuration changed” / “Hekate conflict” 해결하기",
      "pl": "Jak naprawić „Boot configuration changed” / „Hekate conflict”",
      "nl": "“Boot configuration changed” / “Hekate conflict” oplossen"
    },
    "durations": {
      "en": 49,
      "es": 50,
      "pt": 52,
      "de": 46,
      "fr": 52,
      "it": 49,
      "ja": 43,
      "ko": 39,
      "pl": 49,
      "nl": 44
    }
  },
  {
    "slug": "07-fix-2321-4992",
    "number": "07",
    "category": "errors",
    "tags": [
      "2321-4992",
      "npln",
      "splatoon 3",
      "jamboree",
      "stardew",
      "wonder",
      "pokemon",
      "package3-openpak",
      "fusee",
      "hekate"
    ],
    "titles": {
      "en": "Fix Error 2321-4992 & Which Hekate Entry to Boot",
      "es": "Solucionar error 2321-4992 y qué entrada de Hekate usar",
      "pt": "Corrigir erro 2321-4992 e qual entrada do Hekate iniciar",
      "de": "Fehler 2321-4992 beheben & welchen Hekate-Eintrag starten",
      "fr": "Corriger l’erreur 2321-4992 et quelle entrée Hekate lancer",
      "it": "Risolvere errore 2321-4992 e quale voce Hekate avviare",
      "ja": "エラー 2321-4992 の修正と起動するHekateエントリ",
      "ko": "오류 2321-4992 해결 및 부팅할 Hekate 항목",
      "pl": "Napraw błąd 2321-4992 i wybierz wpis Hekate",
      "nl": "Fout 2321-4992 oplossen & welke Hekate-regel kiezen"
    },
    "durations": {
      "en": 46,
      "es": 45,
      "pt": 46,
      "de": 43,
      "fr": 44,
      "it": 44,
      "ja": 45,
      "ko": 37,
      "pl": 43,
      "nl": 42
    }
  },
  {
    "slug": "08-fix-nat-type-f",
    "number": "08",
    "category": "errors",
    "tags": [
      "nat",
      "nat type f",
      "2618-0201",
      "2618-0006",
      "2618-0513",
      "nncs",
      "dns_mitm",
      "cgnat",
      "diagnostics",
      "repair"
    ],
    "titles": {
      "en": "Fix NAT Type F & 2618-0201 / 2618-0006",
      "es": "Solucionar NAT tipo F y 2618-0201 / 2618-0006",
      "pt": "Corrigir NAT tipo F e 2618-0201 / 2618-0006",
      "de": "NAT-Typ F & 2618-0201 / 2618-0006 beheben",
      "fr": "Corriger NAT de type F et 2618-0201 / 2618-0006",
      "it": "Risolvere NAT tipo F e 2618-0201 / 2618-0006",
      "ja": "NATタイプ F と 2618-0201 / 2618-0006 の修正",
      "ko": "NAT 타입 F 및 2618-0201 / 2618-0006 해결하기",
      "pl": "Jak naprawić NAT typu F i 2618-0201 / 2618-0006",
      "nl": "NAT-type F & 2618-0201 / 2618-0006 oplossen"
    },
    "durations": {
      "en": 47,
      "es": 46,
      "pt": 49,
      "de": 44,
      "fr": 46,
      "it": 46,
      "ja": 49,
      "ko": 42,
      "pl": 50,
      "nl": 45
    }
  },
  {
    "slug": "09-fix-cloud-saves-prodkeys",
    "number": "09",
    "category": "errors",
    "tags": [
      "cloud saves",
      "save data cloud",
      "prod.keys",
      "lockpick",
      "ksp-retail-modulus",
      "backup"
    ],
    "titles": {
      "en": "Fix “Save Data Cloud not set up” (prod.keys)",
      "es": "Solucionar “Save Data Cloud not set up” (prod.keys)",
      "pt": "Corrigir “Save Data Cloud not set up” (prod.keys)",
      "de": "“Save Data Cloud not set up” beheben (prod.keys)",
      "fr": "Corriger « Save Data Cloud not set up » (prod.keys)",
      "it": "Risolvere “Save Data Cloud not set up” (prod.keys)",
      "ja": "「Save Data Cloud not set up」の修正 (prod.keys)",
      "ko": "“Save Data Cloud not set up” 해결하기 (prod.keys)",
      "pl": "Jak naprawić „Save Data Cloud not set up” (prod.keys)",
      "nl": "“Save Data Cloud not set up” oplossen (prod.keys)"
    },
    "durations": {
      "en": 47,
      "es": 46,
      "pt": 47,
      "de": 46,
      "fr": 46,
      "it": 47,
      "ja": 41,
      "ko": 36,
      "pl": 49,
      "nl": 44
    }
  },
  {
    "slug": "10-openpak-hoc",
    "number": "10",
    "category": "advanced",
    "tags": [
      "hoc",
      "horizon-oc",
      "hoc-clk",
      "overclock",
      "loader",
      "hoc.kip",
      "conflict",
      "rollback"
    ],
    "titles": {
      "en": "Using OpenPak + HOC Safely & Recovery",
      "es": "Usar OpenPak + HOC con seguridad y recuperación",
      "pt": "Usar OpenPak + HOC com segurança e recuperação",
      "de": "OpenPak + HOC sicher nutzen & wiederherstellen",
      "fr": "Utiliser OpenPak + HOC en sécurité et récupérer",
      "it": "Usare OpenPak + HOC in sicurezza e ripristino",
      "ja": "OpenPak + HOC を安全に使う・復旧する",
      "ko": "OpenPak + HOC 안전하게 사용 및 복구",
      "pl": "Bezpieczne używanie OpenPak + HOC i odzyskiwanie",
      "nl": "OpenPak + HOC veilig gebruiken & herstellen"
    },
    "durations": {
      "en": 47,
      "es": 52,
      "pt": 54,
      "de": 48,
      "fr": 50,
      "it": 50,
      "ja": 44,
      "ko": 38,
      "pl": 48,
      "nl": 45
    }
  },
  {
    "slug": "11-uninstall-black-screen",
    "number": "11",
    "category": "advanced",
    "tags": [
      "uninstall",
      "revert",
      "nintendo",
      "black screen",
      "recovery",
      "boot.original",
      "contents",
      "sysmodule"
    ],
    "titles": {
      "en": "Switch Back to Nintendo / Uninstall / Recover from Black Screen",
      "es": "Volver a Nintendo / Desinstalar / Recuperar de pantalla negra",
      "pt": "Voltar para a Nintendo / Desinstalar / Recuperar tela preta",
      "de": "Zurück zu Nintendo / Deinstallieren / Blackscreen retten",
      "fr": "Revenir à Nintendo / Désinstaller / Écran noir",
      "it": "Tornare a Nintendo / Disinstallare / Schermo nero",
      "ja": "Nintendo に戻す / アンインストール / ブラックアウト復旧",
      "ko": "Nintendo로 복귀 / 제거 / 블랙 스크린 복구",
      "pl": "Powrót do Nintendo / Odinstalowanie / Czarny ekran",
      "nl": "Terug naar Nintendo / Verwijderen / Zwart scherm herstellen"
    },
    "durations": {
      "en": 47,
      "es": 47,
      "pt": 51,
      "de": 42,
      "fr": 44,
      "it": 46,
      "ja": 41,
      "ko": 37,
      "pl": 46,
      "nl": 43
    }
  },
  {
    "slug": "12-migrate-nextendo",
    "number": "12",
    "category": "advanced",
    "tags": [
      "migrate",
      "nextendo",
      "switch",
      "hosts",
      "linkalho",
      "ldn_mitm",
      "lan-play"
    ],
    "titles": {
      "en": "Migrating from Nextendo (or Another Network) to OpenPak",
      "es": "Migrar de Nextendo (u otra red) a OpenPak",
      "pt": "Migrar do Nextendo (ou outra rede) para o OpenPak",
      "de": "Von Nextendo (oder einem anderen Netz) zu OpenPak wechseln",
      "fr": "Migrer de Nextendo (ou un autre réseau) vers OpenPak",
      "it": "Migrare da Nextendo (o un'altra rete) a OpenPak",
      "ja": "Nextendo（または他ネットワーク）から OpenPak へ移行する",
      "ko": "Nextendo(또는 다른 네트워크)에서 OpenPak으로 이전하기",
      "pl": "Migracja z Nextendo (lub innej sieci) do OpenPak",
      "nl": "Overstappen van Nextendo (of een ander netwerk) naar OpenPak"
    },
    "durations": {
      "en": 48,
      "es": 48,
      "pt": 49,
      "de": 45,
      "fr": 47,
      "it": 46,
      "ja": 43,
      "ko": 38,
      "pl": 47,
      "nl": 44
    }
  },
  {
    "slug": "13-openpak-rewards",
    "number": "13",
    "category": "community",
    "tags": [
      "rewards",
      "points",
      "missions",
      "badges",
      "shop",
      "themes",
      "icons",
      "stumble tokens",
      "kudos",
      "bolts of cloth"
    ],
    "titles": {
      "en": "OpenPak Rewards: Earn & Spend Free Points",
      "es": "OpenPak Rewards: gana y gasta puntos gratis",
      "pt": "OpenPak Rewards: ganhe e gaste pontos grátis",
      "de": "OpenPak Rewards: Punkte kostenlos sammeln & einlösen",
      "fr": "OpenPak Rewards : gagner et dépenser des points gratuits",
      "it": "OpenPak Rewards: guadagna e spendi punti gratis",
      "ja": "OpenPak Rewards：無料ポイントの獲得と使い方",
      "ko": "OpenPak Rewards: 무료 포인트 적립 및 사용",
      "pl": "OpenPak Rewards: zdobywaj i wydawaj darmowe punkty",
      "nl": "OpenPak Rewards: gratis punten verdienen & besteden"
    },
    "durations": {
      "en": 46,
      "es": 48,
      "pt": 48,
      "de": 45,
      "fr": 46,
      "it": 45,
      "ja": 46,
      "ko": 40,
      "pl": 45,
      "nl": 42
    }
  },
  {
    "slug": "14-report-bug-get-help",
    "number": "14",
    "category": "community",
    "tags": [
      "help",
      "support",
      "bug",
      "ticket",
      "diagnostics.txt",
      "status",
      "privacy",
      "report"
    ],
    "titles": {
      "en": "How to Report a Bug & Get Help",
      "es": "Cómo reportar un error y pedir ayuda",
      "pt": "Como reportar um bug e pedir ajuda",
      "de": "Fehler melden & Hilfe bekommen",
      "fr": "Signaler un bug et obtenir de l’aide",
      "it": "Come segnalare un bug e chiedere aiuto",
      "ja": "バグの報告とサポートの受け方",
      "ko": "버그 신고 및 도움받기",
      "pl": "Jak zgłosić błąd i uzyskać pomoc",
      "nl": "Een bug melden & hulp krijgen"
    },
    "durations": {
      "en": 47,
      "es": 49,
      "pt": 51,
      "de": 47,
      "fr": 47,
      "it": 47,
      "ja": 49,
      "ko": 39,
      "pl": 47,
      "nl": 43
    }
  },
  {
    "slug": "15-updating-games-eshop",
    "number": "15",
    "category": "community",
    "tags": [
      "eshop",
      "update",
      "games",
      "2124-3001",
      "2811-6200",
      "store",
      "homebrew",
      "titles"
    ],
    "titles": {
      "en": "Updating Games & Using the OpenPak eShop",
      "es": "Actualizar juegos y usar la eShop de OpenPak",
      "pt": "Atualizar jogos e usar a eShop do OpenPak",
      "de": "Spiele updaten & OpenPak eShop nutzen",
      "fr": "Mettre à jour ses jeux et utiliser l’eShop OpenPak",
      "it": "Aggiornare i giochi e usare l’OpenPak eShop",
      "ja": "ゲームの更新とOpenPak eShopの使い方",
      "ko": "게임 업데이트 및 OpenPak eShop 사용법",
      "pl": "Aktualizacja gier i korzystanie z OpenPak eShop",
      "nl": "Games updaten & de OpenPak eShop gebruiken"
    },
    "durations": {
      "en": 47,
      "es": 47,
      "pt": 48,
      "de": 43,
      "fr": 42,
      "it": 44,
      "ja": 44,
      "ko": 42,
      "pl": 48,
      "nl": 44
    }
  }
];
