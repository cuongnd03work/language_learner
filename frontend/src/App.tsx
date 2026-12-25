import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  BrowserRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  Menu,
  Search,
  Plus,
  Home,
  Layers,
  Folder as FolderIcon,
  Mic2,
  Sun,
  Moon,
  Palette,
  Trash2,
  Cpu,
  Upload,
  FolderPlus,
  BookOpen,
  BookOpenText,
} from "lucide-react";
import { api } from "./api";
import type { Folder, SystemStatus } from "./types";
import { formatBytes } from "./audioHelper";
import { Button, IconButton } from "./components/ui";
import ImportModal from "./components/ImportModal";
import DictionaryWidget from "./components/DictionaryWidget";
import HomePage from "./pages/HomePage";
import LibraryPage from "./pages/LibraryPage";
import FolderDetailPage from "./pages/FolderDetailPage";
import SetDetailPage from "./pages/SetDetailPage";
import FlashcardPage from "./pages/FlashcardPage";
import LearnPage from "./pages/LearnPage";
import ListeningPage from "./pages/ListeningPage";
import PodcastPage from "./pages/PodcastPage";
import GrammarLibraryPage from "./pages/GrammarLibraryPage";
import GrammarLessonPage from "./pages/GrammarLessonPage";

export type ThemePreset = "midnight" | "obsidian" | "light";

interface ShellContextValue {
  folders: Folder[];
  refreshFolders: () => Promise<void>;
  openImport: () => void;
  openNewSet: () => void;
  openNewFolder: () => void;
  dataVersion: number;
  bumpDataVersion: () => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside AppShell");
  return ctx;
}

function useTheme() {
  const [theme, setTheme] = useState<ThemePreset>(() => {
    try {
      const saved = localStorage.getItem("koriflow_theme");
      if (saved === "light" || saved === "obsidian" || saved === "midnight") return saved;
    } catch {}
    return "midnight";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("dark", "theme-obsidian");
    if (theme === "obsidian") root.classList.add("dark", "theme-obsidian");
    else if (theme === "midnight") root.classList.add("dark");
    try {
      localStorage.setItem("koriflow_theme", theme);
    } catch {}
  }, [theme]);

  const cycleTheme = () => {
    setTheme((t) => (t === "midnight" ? "obsidian" : t === "obsidian" ? "light" : "midnight"));
  };

  return { theme, setTheme, cycleTheme };
}

function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { theme, cycleTheme } = useTheme();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  const [folders, setFolders] = useState<Folder[]>([]);
  const [dataVersion, setDataVersion] = useState(0);

  // Global modals
  const [showImport, setShowImport] = useState(false);
  const [showNewSet, setShowNewSet] = useState(false);
  const [newSetTitle, setNewSetTitle] = useState("");
  const [newSetDesc, setNewSetDesc] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderPinned, setNewFolderPinned] = useState(true);

  const isFocusMode =
    location.pathname.endsWith("/flashcards") ||
    location.pathname.endsWith("/learn") ||
    location.pathname.endsWith("/listening");

  async function refreshFolders() {
    try {
      const list = await api.listFolders();
      setFolders(list);
    } catch {}
  }

  async function loadStatus() {
    try {
      setStatus(await api.getStatus());
    } catch {}
  }

  useEffect(() => {
    loadStatus();
    refreshFolders();
  }, [dataVersion]);

  // Close menus on route change
  useEffect(() => {
    setShowCreateMenu(false);
    setShowStatusMenu(false);
  }, [location.pathname]);

  const bumpDataVersion = () => setDataVersion((v) => v + 1);

  async function handleClearCache() {
    await api.clearCache();
    await loadStatus();
    setShowStatusMenu(false);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/library/sets?q=${encodeURIComponent(q)}` : "/library/sets");
  }

  async function handleCreateSet(e: React.FormEvent) {
    e.preventDefault();
    if (!newSetTitle.trim()) return;
    const created = await api.createSet(newSetTitle.trim(), newSetDesc.trim());
    setNewSetTitle("");
    setNewSetDesc("");
    setShowNewSet(false);
    bumpDataVersion();
    navigate(`/sets/${created.id}`);
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const created = await api.createFolder(newFolderName.trim(), "", newFolderPinned);
    setNewFolderName("");
    setShowNewFolder(false);
    await refreshFolders();
    bumpDataVersion();
    navigate(`/folders/${created.id}`);
  }

  const pinnedFolders = folders.filter((f) => f.pinned);

  const navItemCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-nav px-3 py-2.5 text-sm font-semibold transition ${
      isActive
        ? "bg-brand-soft text-brand-text"
        : "text-muted hover:bg-surface2 hover:text-ink"
    }`;

  const themeIcon =
    theme === "light" ? (
      <Sun className="w-4 h-4" />
    ) : theme === "obsidian" ? (
      <Palette className="w-4 h-4" />
    ) : (
      <Moon className="w-4 h-4" />
    );

  const ctxValue: ShellContextValue = {
    folders,
    refreshFolders,
    openImport: () => setShowImport(true),
    openNewSet: () => setShowNewSet(true),
    openNewFolder: () => setShowNewFolder(true),
    dataVersion,
    bumpDataVersion,
  };

  return (
    <ShellContext.Provider value={ctxValue}>
      <div className="min-h-screen bg-canvas text-ink">
        {/* Borderless Quizlet-inspired Top Bar */}
        {!isFocusMode && (
          <header className="sticky top-0 z-30 h-16 bg-canvas/95 backdrop-blur-sm">
            <div className="flex h-full items-center justify-between gap-4 px-3 sm:px-5">
              {/* Left: Hamburger + minimalist K monogram (no box, no subtitle) */}
              <div className="flex items-center gap-2 w-48 shrink-0">
                <IconButton
                  onClick={() => setSidebarOpen((v) => !v)}
                  aria-label="Toggle sidebar"
                  data-testid="sidebar-toggle"
                >
                  <Menu className="w-5 h-5" />
                </IconButton>
                <Link
                  to="/"
                  className="inline-flex items-center px-2 py-1 text-2xl font-black tracking-tighter text-ink hover:text-brand transition"
                  aria-label="KoriFlow Home"
                >
                  K
                </Link>
              </div>

              {/* Center: Global Search */}
              <form
                onSubmit={handleSearchSubmit}
                className="flex-1 max-w-xl hidden sm:block"
              >
                <div className="relative">
                  <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search study sets, folders, or Korean terms..."
                    className="w-full rounded-input bg-surface2 pl-10 pr-4 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-brand/60 transition"
                    data-testid="global-search"
                  />
                </div>
              </form>

              {/* Right: Round '+' create menu + Theme preset + compact status dot */}
              <div className="flex items-center justify-end gap-2 shrink-0">
                <div className="relative">
                  <IconButton
                    variant="brand"
                    onClick={() => {
                      setShowCreateMenu((v) => !v);
                      setShowStatusMenu(false);
                    }}
                    aria-label="Create or import"
                    data-testid="topbar-create-btn"
                  >
                    <Plus className="w-5 h-5" />
                  </IconButton>

                  {showCreateMenu && (
                    <div className="absolute right-0 mt-2 w-56 rounded-card border border-line bg-surface p-2 shadow-card-dark z-40 space-y-0.5">
                      <button
                        onClick={() => {
                          setShowCreateMenu(false);
                          setShowNewSet(true);
                        }}
                        className="flex w-full items-center gap-3 rounded-nav px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface2 transition"
                      >
                        <BookOpen className="w-4 h-4 text-brand" />
                        Flashcard set
                      </button>
                      <button
                        onClick={() => {
                          setShowCreateMenu(false);
                          setShowImport(true);
                        }}
                        className="flex w-full items-center gap-3 rounded-nav px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface2 transition"
                      >
                        <Upload className="w-4 h-4 text-brand" />
                        Import (.apkg / Paste)
                      </button>
                      <button
                        onClick={() => {
                          setShowCreateMenu(false);
                          setShowNewFolder(true);
                        }}
                        className="flex w-full items-center gap-3 rounded-nav px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface2 transition"
                      >
                        <FolderPlus className="w-4 h-4 text-brand" />
                        Folder
                      </button>
                      <button
                        onClick={() => {
                          setShowCreateMenu(false);
                          navigate("/grammar?new=1");
                        }}
                        className="flex w-full items-center gap-3 rounded-nav px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface2 transition"
                      >
                        <BookOpenText className="w-4 h-4 text-brand" />
                        Grammar lesson
                      </button>
                    </div>
                  )}
                </div>

                <IconButton
                  variant="surface"
                  onClick={cycleTheme}
                  aria-label={`Theme: ${theme}`}
                  title={`Theme: ${theme} (click to switch)`}
                  data-testid="theme-toggle"
                >
                  {themeIcon}
                </IconButton>

                {status && (
                  <div className="relative">
                    <button
                      onClick={() => {
                        loadStatus();
                        setShowStatusMenu((v) => !v);
                        setShowCreateMenu(false);
                      }}
                      className="inline-flex h-9 items-center gap-2 rounded-action border border-line bg-surface px-3 text-xs font-medium text-muted hover:text-ink hover:border-brand/50 transition"
                      data-testid="provider-badge"
                    >
                      <span className="h-2 w-2 rounded-full bg-ok" />
                      <span className="hidden md:inline max-w-[160px] truncate">
                        {status.tts_provider} · {status.llm_model}
                      </span>
                    </button>

                    {showStatusMenu && (
                      <div className="absolute right-0 mt-2 w-80 rounded-card border border-line bg-surface p-4 shadow-card-dark space-y-3 text-xs z-40">
                        <div className="flex items-center gap-2 text-ink font-semibold">
                          <Cpu className="w-4 h-4 text-brand" />
                          Active .env Providers
                        </div>
                        <div className="space-y-1.5 text-muted">
                          <div className="flex justify-between">
                            <span>Word TTS</span>
                            <span className="text-ink font-mono">{status.tts_provider}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Podcast TTS</span>
                            <span className="text-ink font-mono">{status.podcast_tts_provider}</span>
                          </div>
                          <div className="flex justify-between gap-2">
                            <span>LLM Model</span>
                            <span className="text-ink font-mono truncate">{status.llm_model}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>Thinking / Proofread</span>
                            <span className="text-ink font-mono">
                              {status.llm_enable_thinking ? "on" : "off"} /{" "}
                              {status.podcast_proofread_pass ? "on" : "off"}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span>Audio Cache</span>
                            <span className="text-ink font-mono tabular-nums">
                              {status.cache.total_files} ({formatBytes(status.cache.total_bytes)})
                            </span>
                          </div>
                        </div>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={handleClearCache}
                          className="w-full"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Clear Word Audio Cache
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>
        )}

        <div className="flex">
          {/* Collapsible Left Sidebar */}
          {!isFocusMode && sidebarOpen && (
            <aside
              className="sticky top-16 h-[calc(100vh-4rem)] w-64 shrink-0 hidden md:flex flex-col px-3 pb-3 pt-2"
              data-testid="sidebar"
            >
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 pb-3" data-testid="sidebar-nav-scroll">
                <nav className="space-y-1">
                  <NavLink to="/" end className={navItemCls}>
                    <Home className="w-5 h-5" />
                    Home
                  </NavLink>
                </nav>

                <div className="my-4 border-t border-line" />

                <div className="space-y-1">
                  <div className="px-3 pb-1 text-xs font-semibold text-muted">
                    Your library
                  </div>
                  <NavLink to="/library/sets" className={navItemCls}>
                    <Layers className="w-5 h-5" />
                    Flashcards
                  </NavLink>
                  <NavLink to="/grammar" className={navItemCls}>
                    <BookOpenText className="w-5 h-5" />
                    Grammar
                  </NavLink>
                  <NavLink to="/library/folders" className={navItemCls}>
                    <FolderIcon className="w-5 h-5" />
                    Folders
                  </NavLink>
                  <NavLink to="/library/podcasts" className={navItemCls}>
                    <Mic2 className="w-5 h-5" />
                    Podcasts
                  </NavLink>
                </div>

                <div className="my-4 border-t border-line" />

                <div className="space-y-1" data-testid="sidebar-pinned">
                  <div className="px-3 pb-1 text-xs font-semibold text-muted">
                    Pinned
                  </div>
                  {pinnedFolders.map((f) => (
                    <NavLink key={f.id} to={`/folders/${f.id}`} className={navItemCls}>
                      <FolderIcon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{f.name}</span>
                    </NavLink>
                  ))}
                  <button
                    onClick={() => setShowNewFolder(true)}
                    className="flex w-full items-center gap-3 rounded-nav px-3 py-2 text-sm font-medium text-muted hover:bg-surface2 hover:text-ink transition"
                  >
                    <Plus className="w-4 h-4" />
                    New folder
                  </button>
                </div>
              </div>

              <div className="shrink-0 pt-2.5 border-t border-line flex flex-col">
                <DictionaryWidget onSetsChanged={bumpDataVersion} />
              </div>
            </aside>
          )}

          {/* Main Content Area */}
          <main
            className={
              isFocusMode
                ? "mx-auto w-full max-w-5xl px-4 sm:px-6 py-5"
                : "flex-1 min-w-0 px-4 sm:px-8 pb-12 pt-4 max-w-5xl mx-auto"
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/library" element={<LibraryPage defaultTab="sets" />} />
              <Route path="/library/sets" element={<LibraryPage defaultTab="sets" />} />
              <Route path="/library/folders" element={<LibraryPage defaultTab="folders" />} />
              <Route path="/library/podcasts" element={<LibraryPage defaultTab="podcasts" />} />
              <Route path="/folders/:folderId" element={<FolderDetailPage />} />
              <Route path="/sets/:setId" element={<SetDetailPage />} />
              <Route path="/sets/:setId/flashcards" element={<FlashcardPage />} />
              <Route path="/sets/:setId/learn" element={<LearnPage />} />
              <Route path="/sets/:setId/listening" element={<ListeningPage />} />
              <Route path="/sets/:setId/podcasts" element={<PodcastPage />} />
              <Route path="/grammar" element={<GrammarLibraryPage />} />
              <Route path="/grammar/:lessonId" element={<GrammarLessonPage />} />
            </Routes>
          </main>
        </div>

        {/* Global New Set Modal */}
        {showNewSet && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Create a new study set"
          >
            <form
              onSubmit={handleCreateSet}
              className="w-full max-w-md rounded-card border border-line bg-surface p-6 space-y-4 shadow-card-dark"
            >
              <h2 className="text-xl font-bold text-ink">Create a new study set</h2>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Title*</label>
                <input
                  autoFocus
                  value={newSetTitle}
                  onChange={(e) => setNewSetTitle(e.target.value)}
                  placeholder="e.g., TOPIK 2 Daily Verbs"
                  className="w-full rounded-input border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Description</label>
                <textarea
                  rows={3}
                  value={newSetDesc}
                  onChange={(e) => setNewSetDesc(e.target.value)}
                  placeholder="Optional notes"
                  className="w-full rounded-input border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowNewSet(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!newSetTitle.trim()}>
                  Create
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Global New Folder Modal */}
        {showNewFolder && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Create a new folder"
          >
            <form
              onSubmit={handleCreateFolder}
              className="w-full max-w-md rounded-card border border-line bg-surface p-6 space-y-4 shadow-card-dark"
            >
              <h2 className="text-xl font-bold text-ink">Create a new folder</h2>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">Folder name*</label>
                <input
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="e.g., TOPIK 5720 or Hi Korean 1B"
                  className="w-full rounded-input border border-line bg-canvas px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                  required
                />
              </div>
              <label className="flex items-center justify-between text-sm text-ink cursor-pointer">
                <span>Pin to sidebar</span>
                <input
                  type="checkbox"
                  checked={newFolderPinned}
                  onChange={(e) => setNewFolderPinned(e.target.checked)}
                  className="w-4 h-4 accent-brand"
                />
              </label>
              <div className="flex justify-end gap-2.5 pt-2">
                <Button type="button" variant="secondary" onClick={() => setShowNewFolder(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!newFolderName.trim()}>
                  Create folder
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Global Import Modal */}
        {showImport && (
          <ImportModal
            onClose={() => setShowImport(false)}
            onImported={(target) => {
              setShowImport(false);
              refreshFolders();
              bumpDataVersion();
              if (target.folderId && target.createdSetCount > 1) {
                navigate(`/folders/${target.folderId}`);
              } else {
                navigate(`/sets/${target.setId}`);
              }
            }}
          />
        )}
      </div>
    </ShellContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
