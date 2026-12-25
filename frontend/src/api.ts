import type {
  ApkgPreview,
  Card,
  DictionaryLookupRecord,
  DictionaryLookupResponse,
  DictionaryStatus,
  Folder,
  FolderDetail,
  GrammarExercises,
  GrammarGuide,
  GrammarLesson,
  PodcastEpisode,
  PodcastSummary,
  StudySet,
  StudySetDetail,
  SystemStatus,
  VoiceInfo,
} from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, init);
  if (!resp.ok) {
    let msg = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      msg = data.detail || data.message || msg;
    } catch {
      const txt = await resp.text();
      if (txt) msg = txt.slice(0, 300);
    }
    throw new Error(msg);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  getStatus: () => request<SystemStatus>("/api/status"),

  getVoices: (scope: "word" | "podcast" = "word") =>
    request<{ provider: string; default_voice: string; voices: VoiceInfo[] }>(
      `/api/voices?scope=${scope}`
    ),

  clearCache: (provider?: string) =>
    request<{ removed_files: number }>(
      provider ? `/api/audio/cache?provider=${encodeURIComponent(provider)}` : "/api/audio/cache",
      { method: "DELETE" }
    ),

  listFolders: () => request<Folder[]>("/api/folders"),

  createFolder: (name: string, description = "", pinned = false) =>
    request<FolderDetail>("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, pinned }),
    }),

  getFolder: (folderId: number) => request<FolderDetail>(`/api/folders/${folderId}`),

  updateFolder: (
    folderId: number,
    payload: { name?: string; description?: string; pinned?: boolean }
  ) =>
    request<Folder>(`/api/folders/${folderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteFolder: (folderId: number, deleteSets = false) =>
    request<{ deleted: boolean; deleted_sets: number }>(
      `/api/folders/${folderId}?delete_sets=${deleteSets}`,
      { method: "DELETE" }
    ),

  addSetToFolder: (folderId: number, setId: number) =>
    request<Folder>(`/api/folders/${folderId}/sets/${setId}`, { method: "POST" }),

  removeSetFromFolder: (folderId: number, setId: number) =>
    request<Folder>(`/api/folders/${folderId}/sets/${setId}`, { method: "DELETE" }),

  setFolderSets: (folderId: number, setIds: number[]) =>
    request<Folder>(`/api/folders/${folderId}/sets`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ set_ids: setIds }),
    }),

  listAllPodcasts: () => request<PodcastSummary[]>("/api/podcasts"),

  listSets: () => request<StudySet[]>("/api/sets"),

  getSet: (setId: number) => request<StudySetDetail>(`/api/sets/${setId}`),

  createSet: (title: string, description: string) =>
    request<StudySetDetail>("/api/sets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, description }),
    }),

  updateSet: (setId: number, payload: { title?: string; description?: string }) =>
    request<StudySet>(`/api/sets/${setId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteSet: (setId: number) =>
    request<{ deleted: boolean }>(`/api/sets/${setId}`, { method: "DELETE" }),

  resetProgress: (setId: number) =>
    request<{ reset: boolean; set_id: number }>(`/api/sets/${setId}/reset-progress`, {
      method: "POST",
    }),

  addCard: (
    setId: number,
    payload: { korean: string; english: string; romanization?: string; example?: string; note?: string }
  ) =>
    request<Card>(`/api/sets/${setId}/cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  bulkAddCards: (
    setId: number,
    cards: Array<{ korean: string; english: string; romanization?: string; example?: string }>,
    replace = false
  ) =>
    request<{ set_id: number; added_cards: number; replaced?: boolean }>(
      `/api/sets/${setId}/cards/bulk`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cards, replace }),
      }
    ),

  updateCard: (cardId: number, payload: Partial<Card>) =>
    request<Card>(`/api/cards/${cardId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteCard: (cardId: number) =>
    request<{ deleted: boolean }>(`/api/cards/${cardId}`, { method: "DELETE" }),

  updateProgress: (
    cardId: number,
    payload: {
      mode: "flashcard" | "learn" | "listening";
      correct?: boolean;
      mastery_status?: "new" | "learning" | "mastered";
      familiarity?: number;
      starred?: boolean;
    }
  ) =>
    request<Card>(`/api/cards/${cardId}/progress`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  importText: (payload: {
    title: string;
    description: string;
    raw_text: string;
    term_delimiter: string;
    custom_delimiter?: string;
    card_delimiter?: string;
    custom_card_delimiter?: string;
    swap_columns: boolean;
    strip_numbering?: boolean;
  }) =>
    request<{ set_id: number; title: string; imported_cards: number }>("/api/sets/import/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  previewApkg: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<ApkgPreview>("/api/sets/import/apkg/preview", {
      method: "POST",
      body: fd,
    });
  },

  commitApkg: (payload: {
    token: string;
    title: string;
    description: string;
    korean_field_idx: number;
    english_field_idx: number;
    romanization_field_idx: number | null;
    example_field_idx: number | null;
    note_field_idx: number | null;
    import_audio: boolean;
    deck_id?: string | null;
    chunk_size?: number | null;
    max_cards?: number | null;
    folder_id?: number | null;
    create_folder_name?: string | null;
  }) =>
    request<{
      set_id: number;
      created_set_ids?: number[];
      folder_id?: number | null;
      title: string;
      imported_cards: number;
      imported_audio_files: number;
    }>("/api/sets/import/apkg/commit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  pregenerateAudio: (setId: number, voice?: string, speed = 1.0) =>
    request<{ total: number; generated: number; cached: number; errors: string[] }>(
      `/api/sets/${setId}/pregenerate-audio`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice: voice || null, speed }),
      }
    ),

  listPodcasts: (setId: number) => request<PodcastEpisode[]>(`/api/sets/${setId}/podcasts`),

  generatePodcast: (
    setId: number,
    payload: {
      podcast_type: string;
      speaker1_voice: string;
      speaker2_voice: string;
      duration: string;
      level: string;
      language: string;
      check_in_questions: boolean;
      topic_hint?: string;
    }
  ) =>
    request<PodcastEpisode>(`/api/sets/${setId}/podcasts/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deletePodcast: (podcastId: number) =>
    request<{ deleted: boolean }>(`/api/podcasts/${podcastId}`, { method: "DELETE" }),

  listGrammar: () => request<GrammarLesson[]>("/api/grammar"),

  getGrammar: (lessonId: number) => request<GrammarLesson>(`/api/grammar/${lessonId}`),

  createGrammar: (payload: {
    title: string;
    chapter?: string;
    level?: string;
    summary?: string;
    guide?: GrammarGuide;
    exercises?: GrammarExercises;
    linked_set_id?: number | null;
  }) =>
    request<GrammarLesson>("/api/grammar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateGrammar: (
    lessonId: number,
    payload: {
      title?: string;
      chapter?: string;
      level?: string;
      summary?: string;
      guide?: GrammarGuide;
      exercises?: GrammarExercises;
      linked_set_id?: number | null;
      completed_steps?: string[];
      mastered?: boolean;
    }
  ) =>
    request<GrammarLesson>(`/api/grammar/${lessonId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteGrammar: (lessonId: number) =>
    request<{ deleted: boolean; lesson_id: number }>(`/api/grammar/${lessonId}`, {
      method: "DELETE",
    }),

  generateGrammarExercises: (
    lessonId: number,
    payload: { linked_set_id?: number | null; mode?: "replace" | "append" }
  ) =>
    request<GrammarLesson>(`/api/grammar/${lessonId}/generate-exercises`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  clearGeneratedGrammarExercises: (lessonId: number) =>
    request<GrammarLesson>(`/api/grammar/${lessonId}/generated-exercises`, {
      method: "DELETE",
    }),

  getDictionaryStatus: () => request<DictionaryStatus>("/api/dictionary/status"),

  lookupDictionary: (
    q: string,
    opts?: { record?: boolean; useLlmFallback?: boolean; limit?: number }
  ) => {
    const params = new URLSearchParams({ q });
    if (opts?.record !== undefined) params.set("record", String(opts.record));
    if (opts?.useLlmFallback !== undefined) {
      params.set("use_llm_fallback", String(opts.useLlmFallback));
    }
    if (opts?.limit !== undefined) params.set("limit", String(opts.limit));
    return request<DictionaryLookupResponse>(`/api/dictionary/lookup?${params.toString()}`);
  },

  recordDictionaryLookup: (payload: {
    word: string;
    query?: string;
    pos?: string;
    definitions?: string[];
    romanization?: string;
    hanja?: string;
    level?: string;
    example_ko?: string;
    example_en?: string;
    source?: string;
  }) =>
    request<DictionaryLookupRecord>("/api/dictionary/lookups/record", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  listDictionaryLookups: (
    status: "inbox" | "saved" | "ignored" | "all" = "inbox",
    sort: "frequent" | "recent" = "frequent"
  ) =>
    request<DictionaryLookupRecord[]>(
      `/api/dictionary/lookups?status=${encodeURIComponent(status)}&sort=${encodeURIComponent(sort)}`
    ),

  updateDictionaryLookup: (
    lookupId: number,
    payload: { status?: "inbox" | "saved" | "ignored"; definition_en?: string }
  ) =>
    request<DictionaryLookupRecord>(`/api/dictionary/lookups/${lookupId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteDictionaryLookup: (lookupId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/dictionary/lookups/${lookupId}`, {
      method: "DELETE",
    }),

  exportDictionaryToSet: (payload: {
    lookup_ids: number[];
    mode: "new_set" | "existing_set";
    set_title?: string;
    set_description?: string;
    target_set_id?: number | null;
    folder_id?: number | null;
  }) =>
    request<{ set_id: number; title: string; added_count: number }>("/api/dictionary/export-set", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
};

export function wordAudioUrl(opts: {
  text?: string;
  cardId?: number;
  voice?: string;
  speed?: number;
  useImported?: boolean;
}): string {
  const params = new URLSearchParams();
  if (opts.text) params.set("text", opts.text);
  if (opts.cardId !== undefined) params.set("card_id", String(opts.cardId));
  if (opts.voice) params.set("voice", opts.voice);
  if (opts.speed !== undefined) params.set("speed", String(opts.speed));
  if (opts.useImported !== undefined) params.set("use_imported", String(opts.useImported));
  return `/api/audio/word?${params.toString()}`;
}
