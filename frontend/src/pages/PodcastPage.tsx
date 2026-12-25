import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Plus, Trash2, Loader2 } from "lucide-react";
import { StudyIcon } from "../components/icons/StudyIcon";
import { api } from "../api";
import type { PodcastEpisode, StudySetDetail } from "../types";
import GeneratePodcastModal from "../components/GeneratePodcastModal";
import PodcastPlayer from "../components/PodcastPlayer";
import { formatMs } from "../audioHelper";

export default function PodcastPage() {
  const { setId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const id = Number(setId);
  const requestedEpisode = Number(searchParams.get("episode") || 0);

  const [setData, setSetData] = useState<StudySetDetail | null>(null);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.getSet(id), api.listPodcasts(id)])
      .then(([s, p]) => {
        setSetData(s);
        setEpisodes(p);
        if (p.length > 0) {
          const match = requestedEpisode ? p.find((ep) => ep.id === requestedEpisode) : null;
          setSelectedId(match ? match.id : p[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, [id]);

  const activeEpisode = episodes.find((e) => e.id === selectedId) || episodes[0] || null;

  async function handleDelete(e: React.MouseEvent, podcastId: number) {
    e.stopPropagation();
    await api.deletePodcast(podcastId);
    setEpisodes((prev) => {
      const next = prev.filter((item) => item.id !== podcastId);
      if (selectedId === podcastId) setSelectedId(next[0]?.id ?? null);
      return next;
    });
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        Loading Podcast Studio...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => navigate(`/sets/${id}`)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink transition"
          >
            <ArrowLeft className="w-4 h-4" />
            {setData?.title || "Back"}
          </button>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2.5">
            <StudyIcon name="podcast" size={26} />
            Podcast Studio
          </h1>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 rounded-action bg-brand px-5 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover transition"
        >
          <Plus className="w-4 h-4" />
          Generate a podcast
        </button>
      </div>

      {episodes.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-line bg-surface2 p-14 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-brand-soft flex items-center justify-center mx-auto">
            <StudyIcon name="podcast" size={32} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-ink">No podcasts for this deck yet</h2>
            <p className="text-sm text-muted mt-1 max-w-md mx-auto">
              Generate a natural 2-speaker Korean conversation using your vocabulary words, with synced audio, highlighted terms, and optional check-in questions.
            </p>
          </div>
          <button
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 rounded-action bg-brand px-6 py-2.5 text-sm font-semibold text-brand-ink hover:bg-brand-hover transition"
          >
            Generate your first podcast
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted px-1">
              Episodes ({episodes.length})
            </div>
            {episodes.map((ep) => {
              const isSelected = activeEpisode?.id === ep.id;
              return (
                <div
                  key={ep.id}
                  onClick={() => setSelectedId(ep.id)}
                  className={`group cursor-pointer rounded-xl border p-4 transition space-y-1.5 shadow-card ${
                    isSelected
                      ? "border-brand bg-brand-soft"
                      : "border-line bg-surface hover:bg-surface2"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-sm text-ink line-clamp-2">{ep.title}</div>
                    <button
                      onClick={(e) => handleDelete(e, ep.id)}
                      className="rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:bg-bad-soft hover:text-bad transition"
                      aria-label={`Delete ${ep.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted tabular-nums">
                    <span>{ep.podcast_type}</span>
                    <span>·</span>
                    <span>{formatMs(ep.duration_ms)}</span>
                    <span>·</span>
                    <span>{ep.dialogue.length} lines</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-8">
            {activeEpisode && <PodcastPlayer episode={activeEpisode} />}
          </div>
        </div>
      )}

      {showModal && setData && (
        <GeneratePodcastModal
          setId={id}
          setTitle={setData.title}
          onClose={() => setShowModal(false)}
          onGenerated={(episode) => {
            setShowModal(false);
            setEpisodes((prev) => [episode, ...prev]);
            setSelectedId(episode.id);
          }}
        />
      )}
    </div>
  );
}
