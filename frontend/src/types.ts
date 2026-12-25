export interface VoiceInfo {
  id: string;
  name: string;
  gender: string;
  lang_hint: string;
}

export interface CacheStats {
  total_files: number;
  total_bytes: number;
  by_provider: Record<string, { files: number; bytes: number }>;
  words_dir: string;
}

export interface SystemStatus {
  tts_provider: string;
  podcast_tts_provider: string;
  supertonic_model: string;
  supertonic_default_voice: string;
  llm_provider: string;
  llm_model: string;
  llm_base_url: string;
  llm_enable_thinking?: boolean;
  podcast_proofread_pass?: boolean;
  llm_has_api_key: boolean;
  available_tts_providers: string[];
  available_llm_providers: string[];
  cache: CacheStats;
}

export interface StudySet {
  id: number;
  title: string;
  description: string;
  source_type: string;
  last_viewed_at?: string | null;
  folder_ids?: number[];
  folder_names?: string[];
  created_at: string;
  updated_at: string;
  card_count: number;
  mastered_count: number;
  learning_count: number;
  familiar_count: number;
  starred_count: number;
  podcast_count: number;
  listening_correct_total: number;
  listening_wrong_total: number;
  listening_accuracy: number | null;
}

export interface Folder {
  id: number;
  name: string;
  description: string;
  pinned: boolean;
  set_count: number;
  total_cards: number;
  mastered_cards: number;
  created_at: string;
  updated_at: string;
}

export interface FolderDetail extends Folder {
  sets: StudySet[];
}

export interface PodcastSummary extends PodcastEpisode {
  set_title?: string;
}

export interface Card {
  id: number;
  set_id: number;
  korean: string;
  english: string;
  romanization: string;
  example: string;
  note: string;
  imported_audio_path: string | null;
  mastery_status: "new" | "learning" | "mastered";
  familiarity: number; // 0 = Unseen, 1 = Familiar, 2 = Mastered
  starred: boolean;
  correct_count: number;
  wrong_count: number;
  listening_correct: number;
  listening_wrong: number;
  created_at: string;
}

export interface StudySetDetail extends StudySet {
  cards: Card[];
}

export interface ApkgFieldMapping {
  korean_field_idx: number;
  english_field_idx: number;
  romanization_field_idx: number | null;
  example_field_idx: number | null;
  note_field_idx: number | null;
}

export interface ApkgDeckPreview {
  deck_id: string;
  deck_name: string;
  note_count: number;
  fields: string[];
  suggested_mapping: ApkgFieldMapping;
  sample_rows: string[][];
  has_audio_media: boolean;
  notes_with_audio: number;
}

export interface ApkgPreview {
  token: string;
  decks: ApkgDeckPreview[];
  deck_name: string;
  note_count: number;
  fields: string[];
  suggested_mapping: ApkgFieldMapping;
  sample_rows: string[][];
  has_audio_media: boolean;
  notes_with_audio: number;
}

export interface MatchedVocab {
  card_id: number;
  korean: string;
  english: string;
  romanization: string;
}

export interface DialogueLine {
  index: number;
  speaker: "speaker1" | "speaker2";
  speaker_name: string;
  voice: string;
  korean: string;
  english: string;
  matched_vocab: MatchedVocab[];
  start_ms: number;
  end_ms: number;
}

export interface CheckInQuestion {
  id: string;
  after_line_index: number;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface PodcastEpisode {
  id: number;
  set_id: number;
  title: string;
  summary: string;
  podcast_type: string;
  speaker1_voice: string;
  speaker2_voice: string;
  speaker1_name: string;
  speaker2_name: string;
  duration_setting: string;
  level: string;
  language_mode: string;
  check_in_enabled: boolean;
  audio_path: string;
  duration_ms: number;
  dialogue: DialogueLine[];
  check_in_questions: CheckInQuestion[];
  tts_provider: string;
  llm_model: string;
  created_at: string;
}
