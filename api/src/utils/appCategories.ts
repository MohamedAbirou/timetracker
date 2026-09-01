/**
 * App classification for the User Activity page.
 *
 * Strategy (in priority order):
 *   1. Window-title keywords — catches specific sites inside browsers
 *      (e.g. "YouTube - Google Chrome" → Entertainment)
 *   2. Resolved display name — extracted from window title or process-name map
 *   3. Fallback → "Other"
 *
 * The display name is extracted from the window title's last segment after
 * " - " / " — " / " – " (the near-universal convention on Windows/macOS).
 * A known-process-name map provides a fallback when the title is empty or
 * doesn't contain a separator.
 */

export type AppCategory =
  | "Productivity"
  | "Communication"
  | "Browsing"
  | "Design"
  | "Documents"
  | "Entertainment"
  | "Other";

export const CATEGORY_COLORS: Record<AppCategory, string> = {
  Productivity: "#22c55e",
  Communication: "#3b82f6",
  Browsing: "#f59e0b",
  Design: "#a855f7",
  Documents: "#06b6d4",
  Entertainment: "#ef4444",
  Other: "#6b7280",
};

// ── Display-name resolution ────────────────────────────────────

/** Map of lowercase process names → friendly display names. */
const PROCESS_DISPLAY_NAMES: Record<string, string> = {
  // IDEs & editors
  code: "Visual Studio Code",
  cursor: "Cursor",
  windsurf: "Windsurf",
  idea64: "IntelliJ IDEA",
  idea: "IntelliJ IDEA",
  webstorm64: "WebStorm",
  webstorm: "WebStorm",
  phpstorm64: "PHPStorm",
  phpstorm: "PHPStorm",
  pycharm64: "PyCharm",
  pycharm: "PyCharm",
  goland64: "GoLand",
  goland: "GoLand",
  rider64: "Rider",
  rider: "Rider",
  datagrip64: "DataGrip",
  datagrip: "DataGrip",
  rubymine64: "RubyMine",
  rubymine: "RubyMine",
  clion64: "CLion",
  clion: "CLion",
  "android studio": "Android Studio",
  sublime_text: "Sublime Text",
  notepad: "Notepad",
  "notepad++": "Notepad++",
  // Browsers
  chrome: "Google Chrome",
  firefox: "Mozilla Firefox",
  msedge: "Microsoft Edge",
  safari: "Safari",
  opera: "Opera",
  brave: "Brave",
  arc: "Arc",
  vivaldi: "Vivaldi",
  // Communication
  slack: "Slack",
  teams: "Microsoft Teams",
  zoom: "Zoom",
  discord: "Discord",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  outlook: "Microsoft Outlook",
  thunderbird: "Thunderbird",
  skype: "Skype",
  // Design
  figma: "Figma",
  photoshop: "Adobe Photoshop",
  illustrator: "Adobe Illustrator",
  xd: "Adobe XD",
  sketch: "Sketch",
  blender: "Blender",
  // Documents & databases
  winword: "Microsoft Word",
  excel: "Microsoft Excel",
  powerpnt: "Microsoft PowerPoint",
  onenote: "OneNote",
  acrobat: "Adobe Acrobat",
  notion: "Notion",
  obsidian: "Obsidian",
  mysqlworkbench: "MySQL Workbench",
  dbeaver: "DBeaver",
  "pgadmin4": "pgAdmin",
  // Terminals
  "windowsterminal": "Windows Terminal",
  iterm2: "iTerm2",
  warp: "Warp",
  hyper: "Hyper",
  alacritty: "Alacritty",
  // Dev tools
  postman: "Postman",
  insomnia: "Insomnia",
  docker: "Docker Desktop",
  gitkraken: "GitKraken",
  sourcetreehost: "Sourcetree",
  // Misc
  explorer: "File Explorer",
  finder: "Finder",
  spotify: "Spotify",
  vlc: "VLC",
};

/**
 * Resolve a human-readable display name from process name + window title.
 *
 * Most apps put their name as the last segment of the title:
 *   "file.ts - project - Visual Studio Code"  →  "Visual Studio Code"
 *   "CRM - AZORA - Google Chrome"             →  "Google Chrome"
 *   "MySQL Workbench"                         →  "MySQL Workbench"
 */
export function resolveDisplayName(
  processName: string | null,
  windowTitle: string | null,
): string {
  // 1. Try title-based extraction (last segment after separator)
  if (windowTitle) {
    for (const sep of [" - ", " — ", " – "]) {
      const idx = windowTitle.lastIndexOf(sep);
      if (idx !== -1) {
        const name = windowTitle.slice(idx + sep.length).trim();
        if (name.length > 1) return name;
      }
    }
  }

  // 2. Look up process name in known map
  if (processName) {
    const mapped = PROCESS_DISPLAY_NAMES[processName.toLowerCase()];
    if (mapped) return mapped;
  }

  // 3. Use window title as-is if it's short enough to be an app name
  if (windowTitle && windowTitle.length > 0 && windowTitle.length <= 40) {
    return windowTitle;
  }

  return processName || "Unknown";
}

// ── Categorization ─────────────────────────────────────────────

/**
 * Keywords matched against the FULL window title (case-insensitive).
 * Checked first — this is how we detect specific sites inside browsers.
 */
const TITLE_KEYWORDS: { category: AppCategory; keywords: string[] }[] = [
  {
    category: "Entertainment",
    keywords: [
      "youtube",
      "netflix",
      "spotify",
      "twitter",
      "x.com",
      "facebook",
      "instagram",
      "reddit",
      "tiktok",
      "twitch",
      "steam",
      "disney+",
      "hulu",
      "amazon prime video",
      "pinterest",
      "snapchat",
      "linkedin",
    ],
  },
  {
    category: "Productivity",
    keywords: [
      "github",
      "gitlab",
      "bitbucket",
      "stackoverflow",
      "stack overflow",
      "jira",
      "confluence",
      "linear app",
      "vercel",
      "netlify",
      "aws console",
      "azure portal",
      "google cloud",
      "docker hub",
      "npm",
      "crates.io",
      "pypi",
    ],
  },
  {
    category: "Communication",
    keywords: [
      "slack",
      "teams",
      "discord",
      "gmail",
      "outlook",
      "mail",
      "whatsapp web",
      "telegram web",
      "google meet",
      "zoom meeting",
    ],
  },
  {
    category: "Documents",
    keywords: [
      "google docs",
      "google sheets",
      "google slides",
      "docs.google.com",
      "sheets.google.com",
      "notion.so",
    ],
  },
  {
    category: "Design",
    keywords: ["figma.com", "canva.com"],
  },
];

/**
 * Patterns matched against the resolved display name AND the raw process name
 * (case-insensitive substring).
 */
const APP_PATTERNS: { category: AppCategory; patterns: string[] }[] = [
  {
    category: "Productivity",
    patterns: [
      "visual studio",
      "vs code",
      "vscode",
      "code.exe",
      "intellij",
      "webstorm",
      "phpstorm",
      "pycharm",
      "rider",
      "goland",
      "datagrip",
      "rubymine",
      "clion",
      "android studio",
      "sublime",
      "atom",
      "vim",
      "neovim",
      "emacs",
      "cursor",
      "windsurf",
      "zed",
      "terminal",
      "iterm",
      "warp",
      "hyper",
      "alacritty",
      "cmd.exe",
      "powershell",
      "windows terminal",
      "postman",
      "insomnia",
      "github desktop",
      "sourcetree",
      "gitkraken",
      "docker",
      "jenkins",
      "jira",
      "linear",
      "asana",
      "trello",
      "clickup",
      "monday.com",
      "mysql workbench",
      "dbeaver",
      "pgadmin",
      "mongodb compass",
      "redis insight",
      "tableplus",
      "sequel pro",
      "datagrip",
    ],
  },
  {
    category: "Communication",
    patterns: [
      "slack",
      "microsoft teams",
      "teams",
      "zoom",
      "google meet",
      "discord",
      "whatsapp",
      "telegram",
      "signal",
      "outlook",
      "thunderbird",
      "mail",
      "gmail",
      "messages",
      "skype",
      "webex",
    ],
  },
  {
    category: "Design",
    patterns: [
      "figma",
      "photoshop",
      "illustrator",
      "sketch",
      "canva",
      "adobe xd",
      "affinity",
      "blender",
      "indesign",
      "lightroom",
      "premiere",
      "after effects",
      "davinci resolve",
    ],
  },
  {
    category: "Documents",
    patterns: [
      "microsoft word",
      "word",
      "winword",
      "microsoft excel",
      "excel",
      "microsoft powerpoint",
      "powerpoint",
      "google docs",
      "google sheets",
      "google slides",
      "notion",
      "obsidian",
      "onenote",
      "evernote",
      "acrobat",
      "pdf",
      "libreoffice",
      "numbers",
      "pages",
      "keynote",
    ],
  },
  {
    category: "Entertainment",
    patterns: [
      "youtube",
      "netflix",
      "spotify",
      "twitter",
      "x.com",
      "facebook",
      "instagram",
      "reddit",
      "tiktok",
      "twitch",
      "steam",
      "epic games",
      "disney+",
      "hulu",
      "amazon prime video",
      "pinterest",
      "snapchat",
      "linkedin",
      "vlc",
    ],
  },
  {
    category: "Browsing",
    patterns: [
      "chrome",
      "google chrome",
      "firefox",
      "mozilla firefox",
      "safari",
      "edge",
      "microsoft edge",
      "opera",
      "brave",
      "arc",
      "vivaldi",
    ],
  },
];

/**
 * Classify an activity into a category.
 *
 * Priority:
 *   1. Window-title keywords (catches sites inside browsers)
 *   2. Display-name / process-name pattern matching
 *   3. Fallback → "Other"
 */
export function classifyApp(
  processName: string | null,
  windowTitle: string | null,
  displayName: string,
): AppCategory {
  const titleLower = (windowTitle || "").toLowerCase();

  // 1. Title keyword scan — highest priority, detects specific sites in browsers
  if (titleLower) {
    for (const { category, keywords } of TITLE_KEYWORDS) {
      if (keywords.some((k) => titleLower.includes(k))) {
        return category;
      }
    }
  }

  // 2. Match display name and process name against app patterns
  const targets = [displayName, processName].filter(Boolean) as string[];
  for (const target of targets) {
    const lower = target.toLowerCase();
    for (const { category, patterns } of APP_PATTERNS) {
      if (patterns.some((p) => lower.includes(p))) {
        return category;
      }
    }
  }

  return "Other";
}
