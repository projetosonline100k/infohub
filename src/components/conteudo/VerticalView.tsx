import { IdeiasEmDestaque } from "./IdeiasEmDestaque";
import { AdaptacoesInstalivros } from "./AdaptacoesInstalivros";
import { RoteirosGrade } from "./RoteirosGrade";
import { useState, useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useWorkspaceTabsOpcional } from "@/components/workspace/WorkspaceTabs";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { roteirosNoDocumento, rotuloRoteiros } from "@/lib/conteudo/roteirosNoDocumento";
import { Plus, Trash2, GripVertical, Instagram, Youtube, Sparkles, Check, FileText, Tag, X, List, LayoutGrid, Calendar } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, ChevronRight } from "lucide-react";
import { SlashCommandInput } from "./SlashCommandInput";
import { VideoItem } from "./VideoItem";
import { VideoDetailPanel } from "./VideoDetailPanel";
import { VideoStatusBadge } from "./VideoStatusBadge";
import { CriarRoteirosModal } from "./CriarRoteirosModal";
import { cn } from "@/lib/utils";
import { format, startOfWeek, endOfWeek, addWeeks, subWeeks, isWithinInterval, parseISO, isToday, startOfMonth, endOfMonth, addMonths, subMonths, startOfYear, endOfYear, addYears, subYears, getWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { abrirLinkExterno } from "@/lib/abrirLink";

interface VerticalViewProps {
  clienteId: string;
}

interface VideoReferencia {
  id: string;
  titulo: string;
  thumbnail_url: string | null;
  link_video: string | null;
  plataforma: string;
  ordem: number;
  criador?: string | null;
  data_publicacao?: string | null;
  visualizacoes?: number | null;
  transcricao?: string | null;
}

interface VideoVertical {
  id: string;
  titulo: string;
  descricao: string | null;
  roteiro: string | null;
  status: string;
  ordem: number;
  escalado?: boolean;
  referencia_id?: string | null;
  data_postagem?: string | null;
  destinos?: unknown;
  cliente_id: string;
  origem_plataforma?: string | null;
  created_at?: string;
  ideia_origem_id?: string | null;
}

interface EscalarItem {
  id: string;
  tituloOriginal: string;
  novaHeadline: string;
}

interface TagVideo {
  id: string;
  nome: string;
  cor: string;
}

interface VideoTagRelation {
  video_id: string;
  tag_id: string;
}

interface NovaIdeia {
  headline: string;
  link: string;
  plataforma: "instagram" | "youtube" | "";
  descricao: string;
}

const createEmptyIdeia = (): NovaIdeia => ({
  headline: "",
  link: "",
  plataforma: "",
  descricao: "",
});

const createEmptyIdeias = (): NovaIdeia[] => [createEmptyIdeia()];

const KANBAN_COLUMNS = [
  { id: "ideia", label: "Ideias de vídeos", color: "bg-card border-border", borderColor: "border-l-blue-500" },
  { id: "roteiro", label: "Criando roteiro", color: "bg-card border-border", borderColor: "border-l-yellow-500" },
  // Versão adaptada de um roteiro de outro projeto (hoje: Instalivros → Davi), esperando o Davi aprovar.
  { id: "aprovacao", label: "Aguardando aprovação", color: "bg-card border-border", borderColor: "border-l-orange-500" },
  { id: "gravacao", label: "Gravação", color: "bg-card border-border", borderColor: "border-l-purple-500" },
  { id: "edicao", label: "Edição", color: "bg-card border-border", borderColor: "border-l-cyan-500" },
  // "Prontos para postar" saiu do pipeline; a última etapa agora é "Prontos".
  { id: "postado", label: "Prontos", color: "bg-card border-border", borderColor: "border-l-emerald-500" },
];

const TAG_COLORS = [
  { id: "blue", label: "Azul", class: "bg-blue-500" },
  { id: "green", label: "Verde", class: "bg-green-500" },
  { id: "red", label: "Vermelho", class: "bg-red-500" },
  { id: "purple", label: "Roxo", class: "bg-purple-500" },
  { id: "orange", label: "Laranja", class: "bg-orange-500" },
  { id: "pink", label: "Rosa", class: "bg-pink-500" },
  { id: "yellow", label: "Amarelo", class: "bg-yellow-500" },
  { id: "cyan", label: "Ciano", class: "bg-cyan-500" },
];

const getTagColorClass = (cor: string) => {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-500/20 text-blue-700 dark:text-blue-300 border-blue-500/30",
    green: "bg-green-500/20 text-green-700 dark:text-green-300 border-green-500/30",
    red: "bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/30",
    purple: "bg-purple-500/20 text-purple-700 dark:text-purple-300 border-purple-500/30",
    orange: "bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/30",
    pink: "bg-pink-500/20 text-pink-700 dark:text-pink-300 border-pink-500/30",
    yellow: "bg-yellow-500/20 text-yellow-700 dark:text-yellow-300 border-yellow-500/30",
    cyan: "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
  };
  return colorMap[cor] || colorMap.blue;
};

type ViewMode = "grade" | "lista" | "quadro";
type PeriodoFiltro = "semana" | "mes" | "ano";

const VIEW_MODE_STORAGE_KEY = "conteudo_roteiros_view_mode";

const getStoredViewMode = (clienteId: string): ViewMode => {
  if (typeof window === "undefined") return "grade";

  const storedViewMode = window.localStorage.getItem(`${VIEW_MODE_STORAGE_KEY}:${clienteId}`);
  return storedViewMode === "lista" || storedViewMode === "quadro" ? storedViewMode : "grade";
};

export function VerticalView({ clienteId }: VerticalViewProps) {
  const [videosReferencia, setVideosReferencia] = useState<VideoReferencia[]>([]);
  const [videosKanban, setVideosKanban] = useState<VideoVertical[]>([]);
  const [selectedVideos, setSelectedVideos] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  
  // View mode
  const [viewMode, setViewMode] = useState<ViewMode>(() => getStoredViewMode(clienteId));
  const [periodoFiltro, setPeriodoFiltro] = useState<PeriodoFiltro>("semana");
  const [dataReferencia, setDataReferencia] = useState(new Date());
  
  // Tags state
  const [tags, setTags] = useState<TagVideo[]>([]);
  const [videoTags, setVideoTags] = useState<VideoTagRelation[]>([]);
  const [tagsDialogOpen, setTagsDialogOpen] = useState(false);
  const [novaTag, setNovaTag] = useState({ nome: "", cor: "blue" });
  
  // Form states
  const [novoVideoRef, setNovoVideoRef] = useState({ titulo: "", link_video: "", thumbnail_url: "" });
  const [dialogRefOpen, setDialogRefOpen] = useState(false);
  
  // Nova ideia modal states
  const [showIdeiasModal, setShowIdeiasModal] = useState(false);
  const [novasIdeias, setNovasIdeias] = useState<NovaIdeia[]>(createEmptyIdeias());
  const [statusNovaIdeia, setStatusNovaIdeia] = useState("ideia");
  
  // Escalar modal states
  const [showEscalarModal, setShowEscalarModal] = useState(false);
  const [escalarItems, setEscalarItems] = useState<EscalarItem[]>([]);
  const [escalarTabAtivo, setEscalarTabAtivo] = useState(0);
  
  // Detail panel state
  const [selectedVideo, setSelectedVideo] = useState<VideoVertical | null>(null);
  // Roteiro aberto no endereço da guia (25/10, Davi: "ao entrar em roteiros não mudou o nome da guia"): ?video=<id>.
  // Assim a guia mostra o título do roteiro, o voltar/avançar passa por ele e reabrir a guia volta nele.
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const guias = useWorkspaceTabsOpcional();
  const videoNaUrl = searchParams.get("video");
  const [editVideoTags, setEditVideoTags] = useState<string[]>([]);
  
  // Collapsible groups state
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  
  // Multi-select for batch roteiro creation
  const [selectedForRoteiro, setSelectedForRoteiro] = useState<string[]>([]);
  const [showCriarRoteirosModal, setShowCriarRoteirosModal] = useState(false);

  useEffect(() => {
    fetchVideos();
    fetchTags();
  }, [clienteId]);

  useEffect(() => {
    setViewMode(getStoredViewMode(clienteId));
  }, [clienteId]);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(`${VIEW_MODE_STORAGE_KEY}:${clienteId}`, mode);
    }
  };

  const fetchVideos = async () => {
    setLoading(true);
    const [refResult, kanbanResult, videoTagsResult] = await Promise.all([
      supabase
        .from("videos_referencia")
        .select("*")
        .eq("cliente_id", clienteId)
        .order("ordem"),
      supabase
        .from("videos_vertical")
        .select("*")
        .eq("cliente_id", clienteId)
        .order("ordem"),
      supabase
        .from("videos_vertical_tags")
        .select("video_id, tag_id"),
    ]);

    if (refResult.data) setVideosReferencia(refResult.data);
    if (kanbanResult.data) {
      const videosWithClienteId = kanbanResult.data.map(v => ({ ...v, cliente_id: clienteId }));
      setVideosKanban(videosWithClienteId);
    }
    if (videoTagsResult.data) setVideoTags(videoTagsResult.data);
    setLoading(false);
  };

  const fetchTags = async () => {
    const { data } = await supabase
      .from("tags_video")
      .select("*")
      .eq("cliente_id", clienteId)
      .order("created_at");
    
    if (data) setTags(data);
  };

  const handleAddTag = async () => {
    if (!novaTag.nome.trim()) return;
    
    const { error } = await supabase.from("tags_video").insert({
      cliente_id: clienteId,
      nome: novaTag.nome,
      cor: novaTag.cor,
    });

    if (error) {
      toast.error("Erro ao criar tag");
      return;
    }

    toast.success("Tag criada!");
    setNovaTag({ nome: "", cor: "blue" });
    fetchTags();
  };

  const handleDeleteTag = async (tagId: string) => {
    const { error } = await supabase.from("tags_video").delete().eq("id", tagId);
    if (!error) {
      toast.success("Tag removida");
      fetchTags();
      fetchVideos();
    }
  };

  const getVideoTagIds = (videoId: string): string[] => {
    return videoTags
      .filter(vt => vt.video_id === videoId)
      .map(vt => vt.tag_id);
  };

  const getTagsForVideo = (videoId: string): TagVideo[] => {
    const tagIds = getVideoTagIds(videoId);
    return tags.filter(t => tagIds.includes(t.id));
  };

  const handleAddVideoRef = async () => {
    if (!novoVideoRef.titulo.trim()) return;
    
    const { error } = await supabase.from("videos_referencia").insert({
      cliente_id: clienteId,
      titulo: novoVideoRef.titulo,
      link_video: novoVideoRef.link_video || null,
      thumbnail_url: novoVideoRef.thumbnail_url || null,
      ordem: videosReferencia.length + 1,
    });

    if (error) {
      toast.error("Erro ao adicionar vídeo");
      return;
    }

    toast.success("Vídeo adicionado!");
    setNovoVideoRef({ titulo: "", link_video: "", thumbnail_url: "" });
    setDialogRefOpen(false);
    fetchVideos();
  };

  const handleDeleteVideoRef = async (id: string) => {
    const { error } = await supabase.from("videos_referencia").delete().eq("id", id);
    if (!error) {
      toast.success("Vídeo removido");
      fetchVideos();
    }
  };

  const handleDeleteVideoKanban = async (id: string) => {
    const { error } = await supabase.from("videos_vertical").delete().eq("id", id);
    if (!error) {
      toast.success("Item removido");
      fecharRoteiro();
      fetchVideos();
    }
  };

  // Nova ideia functions
  const updateIdeia = (index: number, field: keyof NovaIdeia, value: string) => {
    setNovasIdeias((prev) =>
      prev.map((ideia, i) =>
        i === index ? { ...ideia, [field]: value } : ideia
      )
    );
  };

  const abrirNovaIdeia = (status = "ideia") => {
    setStatusNovaIdeia(status);
    setNovasIdeias([{ ...createEmptyIdeia(), plataforma: "instagram" }]);
    setShowIdeiasModal(true);
  };

  const adicionarIdeias = async () => {
    const ideiasValidas = novasIdeias.filter((i) => i.headline.trim());
    if (ideiasValidas.length === 0) return;

    try {
      for (const ideia of ideiasValidas) {
        const plataformas = ideia.plataforma ? [ideia.plataforma] : [];

        await supabase
          .from("ideias_conteudo")
          .insert({
            cliente_id: clienteId,
            titulo: ideia.headline.trim(),
            descricao: ideia.descricao.trim() || null,
            plataformas: plataformas,
            link_referencia: ideia.link.trim() || null,
          });

        if (ideia.plataforma === "instagram") {
          await supabase.from("videos_vertical").insert({
            cliente_id: clienteId,
            titulo: ideia.headline.trim(),
            descricao: ideia.descricao.trim() || null,
            status: statusNovaIdeia,
            ordem: videosKanban.filter(v => v.status === statusNovaIdeia).length + 1,
          });
        }

        if (ideia.plataforma === "youtube") {
          await supabase.from("videos_youtube").insert({
            cliente_id: clienteId,
            titulo: ideia.headline.trim(),
            descricao: ideia.descricao.trim() || null,
            status: statusNovaIdeia,
            ordem: 1,
          });
        }
      }

      setNovasIdeias(createEmptyIdeias());
      setShowIdeiasModal(false);
      toast.success(`${ideiasValidas.length} ideia(s) adicionada(s)!`);
      fetchVideos();
    } catch (error) {
      console.error("Erro ao adicionar ideias:", error);
      toast.error("Erro ao adicionar ideias");
    }
  };

  // "+" da grade: documento em branco, já aberto para escrever.
  const criarDocumento = async () => {
    const ordem = Math.max(0, ...videosKanban.filter((v) => v.status === "roteiro").map((v) => v.ordem)) + 1;
    const { data, error } = await supabase.from("videos_vertical").insert({ cliente_id: clienteId, titulo: "Novo documento", status: "roteiro", ordem }).select("*").single();
    if (error || !data) { toast.error("Não consegui criar o documento"); return; }
    const novo = { ...data, cliente_id: clienteId } as VideoVertical;
    setVideosKanban((prev) => [...prev, novo]);
    openDetailPanel(novo);
  };

  // "Ideias em destaque": cria uma CÓPIA da ideia no fim de "Criando
  // roteiro" (ligada por ideia_origem_id). A ideia continua lá em cima,
  // marcada como usada — o banco de ideias não perde nada.
  const moverIdeiaParaRoteiro = async (ideia: { id: string }) => {
    const original = videosKanban.find((v) => v.id === ideia.id);
    if (!original) return;
    const ordem = Math.max(0, ...videosKanban.filter((v) => v.status === "roteiro").map((v) => v.ordem)) + 1;
    const { data, error } = await supabase.from("videos_vertical").insert({
      cliente_id: clienteId,
      titulo: original.titulo,
      descricao: original.descricao,
      roteiro: original.roteiro,
      status: "roteiro",
      ordem,
      referencia_id: original.referencia_id ?? null,
      origem_plataforma: original.origem_plataforma ?? null,
      ideia_origem_id: original.id,
    }).select("*").single();
    if (error || !data) { toast.error("Não foi possível mandar a ideia pro roteiro"); return; }
    setVideosKanban((prev) => [...prev, { ...data, cliente_id: clienteId }]);
    toast.success("Ideia enviada para Criando roteiro");
  };

  // Ideia já usada → em que etapa está o vídeo criado a partir dela.
  const etapaDaIdeia = new Map<string, string>();
  videosKanban.forEach((v) => {
    if (v.ideia_origem_id) etapaDaIdeia.set(v.ideia_origem_id, KANBAN_COLUMNS.find((c) => c.id === v.status)?.label ?? v.status);
  });

  const agendarIdeia = async (ideia: { id: string }, data: string) => {
    setVideosKanban((prev) => prev.map((v) => (v.id === ideia.id ? { ...v, data_postagem: data } : v)));
    const { error } = await supabase.from("videos_vertical").update({ data_postagem: data }).eq("id", ideia.id);
    if (error) { toast.error("Não foi possível adicionar ao cronograma"); void fetchVideos(); }
  };

  const fecharRoteiro = () => {
    setSelectedVideo(null);
    if (videoNaUrl) setSearchParams((sp) => { const n = new URLSearchParams(sp); n.delete("video"); return n; });
  };
  // Endereço → painel: voltar/avançar, guia reaberta ou link com ?video= abrem (ou fecham) o roteiro certo.
  useEffect(() => {
    if (!videoNaUrl) { if (selectedVideo) setSelectedVideo(null); return; }
    if (selectedVideo?.id === videoNaUrl) return;
    const v = videosKanban.find((x) => x.id === videoNaUrl);
    if (v) { setSelectedVideo(v); setEditVideoTags(getVideoTagIds(v.id)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoNaUrl, videosKanban]);
  // Nome da guia: o título do roteiro aberto.
  useEffect(() => {
    if (!guias || !videoNaUrl || selectedVideo?.id !== videoNaUrl) return;
    const caminho = `${location.pathname}${location.search}`;
    guias.nomearEndereco(caminho, selectedVideo.titulo || "Roteiro");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoNaUrl, selectedVideo?.id, selectedVideo?.titulo, location.pathname, location.search]);

  const openDetailPanel = (video: VideoVertical) => {
    setSelectedVideo(video);
    if (videoNaUrl !== video.id) setSearchParams((sp) => { const n = new URLSearchParams(sp); n.set("video", video.id); return n; });
    setEditVideoTags(getVideoTagIds(video.id));
  };

  const toggleVideoTag = (tagId: string) => {
    setEditVideoTags(prev => 
      prev.includes(tagId)
        ? prev.filter(id => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleSaveVideo = async (video: VideoVertical) => {
    // Se está salvando roteiro e video está em "ideia", move para "roteiro"
    const novoStatus = video.roteiro?.trim() && video.status === "ideia" 
      ? "roteiro" 
      : video.status;

    const { error } = await supabase
      .from("videos_vertical")
      .update({
        titulo: video.titulo,
        descricao: video.descricao || null,
        roteiro: video.roteiro || null,
        status: novoStatus,
        data_postagem: video.data_postagem || null,
      })
      .eq("id", video.id);

    if (error) {
      toast.error("Erro ao salvar");
      return;
    }

    // Update tags
    await supabase
      .from("videos_vertical_tags")
      .delete()
      .eq("video_id", video.id);

    if (editVideoTags.length > 0) {
      await supabase.from("videos_vertical_tags").insert(
        editVideoTags.map(tagId => ({
          video_id: video.id,
          tag_id: tagId,
        }))
      );
    }

    toast.success(novoStatus !== video.status 
      ? "Salvo! Movido para 'Criando roteiro'" 
      : "Salvo com sucesso!");
    fecharRoteiro();
    fetchVideos();
  };

  const handleAutoSaveVideo = async (video: VideoVertical) => {
    const novoStatus = video.roteiro?.trim() && video.status === "ideia" 
      ? "roteiro" 
      : video.status;

    const { error } = await supabase
      .from("videos_vertical")
      .update({
        titulo: video.titulo,
        descricao: video.descricao || null,
        roteiro: video.roteiro || null,
        status: novoStatus,
        data_postagem: video.data_postagem || null,
      })
      .eq("id", video.id);

    if (error) {
      throw error;
    }

    const savedVideo = {
      ...video,
      descricao: video.descricao || null,
      roteiro: video.roteiro || null,
      status: novoStatus,
      data_postagem: video.data_postagem || null,
    };

    setSelectedVideo(savedVideo);
    setVideosKanban(prev => prev.map(item => 
      item.id === video.id ? { ...item, ...savedVideo } : item
    ));
  };

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;

    const { source, destination, draggableId } = result;

    if (source.droppableId === destination.droppableId && source.index === destination.index) {
      return;
    }

    const sourceStatus = source.droppableId;
    const destinationStatus = destination.droppableId;
    const movedVideo = videosKanban.find((video) => video.id === draggableId);

    if (!movedVideo) return;

    const sourceVideos = getVideosByStatus(sourceStatus).filter((video) => video.id !== draggableId);
    const destinationVideos = sourceStatus === destinationStatus
      ? sourceVideos
      : getVideosByStatus(destinationStatus);

    const reorderedDestinationVideos = [...destinationVideos];
    reorderedDestinationVideos.splice(destination.index, 0, {
      ...movedVideo,
      status: destinationStatus,
    });

    const reorderedVideos = videosKanban.map((video) => {
      const destinationVideoIndex = reorderedDestinationVideos.findIndex((item) => item.id === video.id);

      if (destinationVideoIndex !== -1) {
        return {
          ...video,
          status: destinationStatus,
          ordem: destinationVideoIndex + 1,
        };
      }

      if (sourceStatus !== destinationStatus && video.status === sourceStatus) {
        const sourceVideoIndex = sourceVideos.findIndex((item) => item.id === video.id);
        return {
          ...video,
          ordem: sourceVideoIndex + 1,
        };
      }

      return video;
    });

    setVideosKanban(reorderedVideos);

    const videosToPersist = reorderedVideos.filter((video) =>
      video.status === destinationStatus || video.status === sourceStatus
    );

    const updates = await Promise.all(
      videosToPersist.map((video) =>
        supabase
          .from("videos_vertical")
          .update({ status: video.status, ordem: video.ordem })
          .eq("id", video.id)
      )
    );

    if (updates.some(({ error }) => error)) {
      toast.error("Erro ao mover item");
      fetchVideos();
    }
  };

  const toggleVideoSelection = (id: string) => {
    setSelectedVideos(prev => 
      prev.includes(id) 
        ? prev.filter(v => v !== id)
        : [...prev, id]
    );
  };

  const handleEscalar = () => {
    if (selectedVideos.length === 0) {
      toast.error("Selecione pelo menos um vídeo");
      return;
    }
    
    const selectedVideoData = videosReferencia.filter(v => selectedVideos.includes(v.id));
    const items: EscalarItem[] = selectedVideoData.map(video => ({
      id: video.id,
      tituloOriginal: video.titulo,
      novaHeadline: video.titulo,
    }));
    
    setEscalarItems(items);
    setEscalarTabAtivo(0);
    setShowEscalarModal(true);
  };

  const handleSalvarEscalar = async () => {
    try {
      for (const item of escalarItems) {
        await supabase.from("videos_vertical").insert({
          cliente_id: clienteId,
          titulo: item.novaHeadline.trim() || item.tituloOriginal,
          status: "ideia",
          ordem: videosKanban.filter(v => v.status === "ideia").length + 1,
          escalado: true,
          referencia_id: item.id,
        });
      }

      toast.success(`${escalarItems.length} ideia(s) escalada(s)!`);
      setShowEscalarModal(false);
      setSelectedVideos([]);
      setEscalarItems([]);
      fetchVideos();
    } catch (error) {
      console.error("Erro ao escalar:", error);
      toast.error("Erro ao escalar vídeos");
    }
  };

  const updateEscalarHeadline = (index: number, value: string) => {
    setEscalarItems(prev => 
      prev.map((item, i) => i === index ? { ...item, novaHeadline: value } : item)
    );
  };

  const getVideosByStatus = (status: string) => 
    videosKanban
      .filter(v => v.status === status)
      .sort((a, b) => a.ordem - b.ordem);

  const relatedVideosForSelected = selectedVideo
    ? getVideosByStatus(selectedVideo.status)
    : [];

  const handleVideoStatusChange = async (videoId: string, completed: boolean) => {
    // Concluído vai pra última etapa, "Prontos" (status postado).
    const newStatus = completed ? "postado" : "ideia";
    const { error } = await supabase
      .from("videos_vertical")
      .update({ status: newStatus })
      .eq("id", videoId);

    if (!error) {
      fetchVideos();
    }
  };

  // Transfer video to YouTube
  const handleTransferToYoutube = async (video: VideoVertical) => {
    try {
      // Insert copy into videos_youtube with origem_plataforma = "vertical"
      const { error: insertError } = await supabase.from("videos_youtube").insert({
        cliente_id: clienteId,
        titulo: video.titulo,
        descricao: video.descricao,
        roteiro: video.roteiro,
        status: video.status,
        ordem: 1,
        origem_plataforma: "vertical"
      });

      if (insertError) throw insertError;

      toast.success("Copiado para YouTube!");
      fetchVideos();
    } catch (error) {
      console.error("Erro ao copiar para YouTube:", error);
      toast.error("Erro ao copiar para YouTube");
    }
  };

  // Period navigation
  const navegarPeriodo = (direcao: "anterior" | "proximo") => {
    if (periodoFiltro === "semana") {
      setDataReferencia(prev => direcao === "anterior" ? subWeeks(prev, 1) : addWeeks(prev, 1));
    } else if (periodoFiltro === "mes") {
      setDataReferencia(prev => direcao === "anterior" ? subMonths(prev, 1) : addMonths(prev, 1));
    } else {
      setDataReferencia(prev => direcao === "anterior" ? subYears(prev, 1) : addYears(prev, 1));
    }
  };

  const getPeriodoLabel = () => {
    if (periodoFiltro === "semana") {
      const inicio = startOfWeek(dataReferencia, { weekStartsOn: 1 });
      const fim = endOfWeek(dataReferencia, { weekStartsOn: 1 });
      return `${format(inicio, "dd/MM")} - ${format(fim, "dd/MM/yyyy")}`;
    } else if (periodoFiltro === "mes") {
      return format(dataReferencia, "MMMM yyyy", { locale: ptBR });
    } else {
      return format(dataReferencia, "yyyy");
    }
  };

  // Group videos by status for list view
  const getGroupedVideos = () => {
    const groups: Record<string, VideoVertical[]> = {};
    
    KANBAN_COLUMNS.forEach(col => {
      const videos = videosKanban.filter(v => v.status === col.id);
      if (videos.length > 0) {
        groups[col.id] = videos;
      }
    });
    
    return groups;
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const toggleRoteiroSelection = (videoId: string) => {
    setSelectedForRoteiro(prev =>
      prev.includes(videoId)
        ? prev.filter(id => id !== videoId)
        : [...prev, videoId]
    );
  };

  const getVideosForRoteiro = () => {
    return videosKanban.filter(v => selectedForRoteiro.includes(v.id));
  };

  const handleCriarRoteirosComplete = () => {
    setSelectedForRoteiro([]);
    fetchVideos();
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64">Carregando...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h2 className="text-2xl font-bold tracking-tight">Roteiros</h2>
          <p className="text-sm text-muted-foreground">{viewMode === "grade" ? "Crie documentos e arraste para Pronto quando for virar vídeo." : "Ideias, etapas e vídeos que performaram."}</p>
        </div>
        <div className="flex items-center rounded-lg border bg-muted/50 p-0.5" role="group" aria-label="Modo de visualização">
          {([["grade", "Documentos", FileText], ["lista", "Lista", List], ["quadro", "Quadro", LayoutGrid]] as const).map(([modo, rotulo, Icone]) => (
            <Button key={modo} variant={viewMode === modo ? "secondary" : "ghost"} size="sm" className="h-8 gap-1.5 px-3" aria-pressed={viewMode === modo} onClick={() => handleViewModeChange(modo)}>
              <Icone className="h-4 w-4" />{rotulo}
            </Button>
          ))}
        </div>
      </div>

      {/* Ideias (inclusive as importadas da planilha de referências) ficam em
          cartões aqui em cima; o quadro abaixo começa em "Criando roteiro". */}
      {viewMode !== "grade" && <IdeiasEmDestaque
        clienteId={clienteId}
        ideias={videosKanban.filter((v) => v.status === "ideia")}
        referencias={new Map(videosReferencia.map((r) => [r.id, r]))}
        usadas={etapaDaIdeia}
        onRegistrar={() => abrirNovaIdeia("ideia")}
        onMoverParaRoteiro={(ideia) => void moverIdeiaParaRoteiro(ideia)}
        onAgendar={(ideia, data) => void agendarIdeia(ideia, data)}
        onAbrir={(ideia) => { const video = videosKanban.find((v) => v.id === ideia.id); if (video) openDetailPanel(video); }}
        onImportado={() => void fetchVideos()}
      />}

      <AdaptacoesInstalivros
        clienteId={clienteId}
        cards={videosKanban.filter((v) => v.status === "aprovacao" && v.origem_plataforma === "instalivros")}
        maiorOrdemGravacao={Math.max(0, ...getVideosByStatus("gravacao").map((v) => v.ordem))}
        onAbrir={(id) => { const video = videosKanban.find((v) => v.id === id); if (video) openDetailPanel(video); }}
        onMudou={() => void fetchVideos()}
      />

      {viewMode === "grade" && (
        <RoteirosGrade
          clienteId={clienteId}
          cards={videosKanban}
          onNovo={() => void criarDocumento()}
          onAbrir={openDetailPanel}
          onApagar={(id) => void handleDeleteVideoKanban(id)}
          onMudou={(id, mudanca) => setVideosKanban((prev) => prev.map((v) => (v.id === id ? { ...v, ...mudanca } : v)))}
        />
      )}

      {/* Pipeline Header with View Toggle */}
      {viewMode !== "grade" && <>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold leading-tight">Pipeline de Produção de Vídeos</h3>
          <p className="text-xs text-muted-foreground">Arraste os cartões entre as colunas para acompanhar seu progresso</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Tags button */}
          <Dialog open={tagsDialogOpen} onOpenChange={setTagsDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <Tag className="h-4 w-4 mr-1" />
                Tags
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Gerenciar Tags</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex gap-2">
                  <Input
                    placeholder="Nome da tag"
                    value={novaTag.nome}
                    onChange={e => setNovaTag(prev => ({ ...prev, nome: e.target.value }))}
                    className="flex-1"
                  />
                  <Button onClick={handleAddTag} size="sm">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                
                <div className="flex flex-wrap gap-2">
                  {TAG_COLORS.map((color) => (
                    <button
                      key={color.id}
                      onClick={() => setNovaTag(prev => ({ ...prev, cor: color.id }))}
                      className={`w-8 h-8 rounded-full ${color.class} transition-all ${
                        novaTag.cor === color.id ? "ring-2 ring-offset-2 ring-primary" : ""
                      }`}
                      title={color.label}
                    />
                  ))}
                </div>

                <div className="border-t pt-4">
                  <p className="text-sm text-muted-foreground mb-3">Tags existentes:</p>
                  {tags.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      Nenhuma tag criada ainda
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {tags.map((tag) => (
                        <div
                          key={tag.id}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium border ${getTagColorClass(tag.cor)}`}
                        >
                          {tag.nome}
                          <button
                            onClick={() => handleDeleteTag(tag.id)}
                            className="ml-1 hover:opacity-70"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Criar Roteiros button */}
          {selectedForRoteiro.length > 0 && (
            <Button 
              size="sm" 
              variant="secondary"
              onClick={() => setShowCriarRoteirosModal(true)}
              className="gap-2"
            >
              <FileText className="h-4 w-4" />
              Criar Roteiros ({selectedForRoteiro.length})
            </Button>
          )}

          {/* Nova ideia button */}
          <Button size="sm" onClick={() => abrirNovaIdeia("ideia")}>
            <Plus className="h-4 w-4 mr-1" />
            Nova ideia
          </Button>
        </div>
      </div>

      {/* List View */}
      {viewMode === "lista" && (
        <div className="space-y-2 border rounded-lg p-4">
          {Object.entries(getGroupedVideos()).map(([status, videos]) => {
            const column = KANBAN_COLUMNS.find(c => c.id === status);
            const isOpen = openGroups[status] !== false; // default open
            const ideiasNoStatus = status === "ideia" ? videos.filter(v => !v.roteiro) : [];
            const allIdeiasSelected = ideiasNoStatus.length > 0 && ideiasNoStatus.every(v => selectedForRoteiro.includes(v.id));
            
            return (
              <Collapsible key={status} open={isOpen} onOpenChange={() => toggleGroup(status)}>
                <div className="flex items-center gap-2 w-full px-3 py-2 hover:bg-muted/50 rounded-md transition-colors">
                  {status === "ideia" && ideiasNoStatus.length > 0 && (
                    <Checkbox
                      checked={allIdeiasSelected}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setSelectedForRoteiro(prev => [...new Set([...prev, ...ideiasNoStatus.map(v => v.id)])]);
                        } else {
                          setSelectedForRoteiro(prev => prev.filter(id => !ideiasNoStatus.map(v => v.id).includes(id)));
                        }
                      }}
                      className="h-4 w-4"
                      onClick={(e) => e.stopPropagation()}
                    />
                  )}
                  <CollapsibleTrigger className="flex items-center gap-2 flex-1">
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="text-sm font-medium">{column?.label || status}</span>
                    <span className={cn(
                      "text-sm",
                      videos.length > 0 ? "text-primary font-medium" : "text-muted-foreground"
                    )}>
                      {videos.length}
                    </span>
                  </CollapsibleTrigger>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => abrirNovaIdeia(status)}
                    title={`Adicionar em ${column?.label || status}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <CollapsibleContent className="pl-4 max-h-[288px] overflow-y-auto scrollbar-thin">
                  {videos.map((video) => (
                    <VideoItem
                      key={video.id}
                      id={video.id}
                      titulo={video.titulo}
                      descricao={video.descricao}
                      roteiro={video.roteiro}
                      status={video.status}
                      escalado={video.escalado}
                      tags={getTagsForVideo(video.id)}
                      origemPlataforma={video.origem_plataforma}
                      onClick={() => openDetailPanel(video)}
                      onStatusChange={(completed) => handleVideoStatusChange(video.id, completed)}
                      selectedForRoteiro={selectedForRoteiro.includes(video.id)}
                      onRoteiroSelectChange={(selected) => {
                        if (selected) {
                          setSelectedForRoteiro(prev => [...prev, video.id]);
                        } else {
                          setSelectedForRoteiro(prev => prev.filter(id => id !== video.id));
                        }
                      }}
                      onTransferPlatform={() => handleTransferToYoutube(video)}
                      plataformaDestino="youtube"
                    />
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
          {videosKanban.length === 0 && (
            <p className="text-center text-muted-foreground py-8">
              Nenhum vídeo na pipeline ainda
            </p>
          )}
        </div>
      )}

      {/* Kanban View */}
      {viewMode === "quadro" && (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex w-0 min-w-full gap-4 overflow-x-auto overscroll-x-contain pb-4">
            {KANBAN_COLUMNS.filter((column) => column.id !== "ideia").map((column) => (
              <div key={column.id} className={`flex-shrink-0 min-w-[260px] w-72 rounded-lg border p-3 ${column.color}`}>
                <h4 className="font-medium text-sm mb-3 flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1">{column.label}</span>
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-6 w-6"
                      onClick={() => abrirNovaIdeia(column.id)}
                      title={`Adicionar em ${column.label}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                    <span className="text-xs bg-background/50 px-2 py-0.5 rounded-full">
                      {getVideosByStatus(column.id).length}
                    </span>
                  </div>
                </h4>
                
                <Droppable droppableId={column.id}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={`min-h-[300px] max-h-[400px] overflow-y-auto scrollbar-thin space-y-3 transition-colors rounded-md ${
                        snapshot.isDraggingOver ? "bg-primary/5" : ""
                      }`}
                    >
                      {getVideosByStatus(column.id).map((video, index) => {
                        const isEscalado = video.escalado === true;
                        const cardBorderClass = isEscalado ? "border-l-primary" : column.borderColor;
                        const cardBgClass = isEscalado ? "bg-primary" : "bg-secondary/50";
                        const textClass = isEscalado ? "text-primary-foreground" : "";
                        
                        return (
                          <Draggable key={video.id} draggableId={video.id} index={index}>
                            {(provided, snapshot) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                className={`${cardBgClass} ${textClass} border-l-2 ${cardBorderClass} rounded-md p-2 group cursor-pointer hover:opacity-90 transition-all ${
                                  snapshot.isDragging ? "shadow-lg ring-2 ring-primary" : ""
                                }`}
                                onClick={() => openDetailPanel(video)}
                              >
                                <div className="flex items-start gap-2">
                                  <div
                                    {...provided.dragHandleProps}
                                    className="mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-grab"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
                                  </div>
                                  <p className={`min-w-0 flex-1 whitespace-normal break-words text-sm font-medium leading-snug ${isEscalado ? "text-primary-foreground" : ""}`}>
                                    {video.titulo}
                                  </p>
                                  {video.origem_plataforma === "instalivros" && (
                                    <span className="inline-flex flex-shrink-0 items-center rounded px-1.5 py-0 text-[10px] font-medium bg-orange-500/15 text-orange-600 dark:text-orange-400">Instalivros</span>
                                  )}
                                  {getTagsForVideo(video.id).length > 0 && (
                                    <div className="flex gap-1 flex-shrink-0">
                                      {getTagsForVideo(video.id).slice(0, 1).map((tag) => (
                                        <span
                                          key={tag.id}
                                          className={`inline-flex items-center px-1.5 py-0 rounded text-[10px] font-medium ${isEscalado ? "bg-primary-foreground/20 text-primary-foreground" : getTagColorClass(tag.cor)}`}
                                        >
                                          {tag.nome}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {video.roteiro && (() => {
                                    // Documento com vários roteiros ("Headline 1", "#2"…): mostra quantos (18/10).
                                    const n = roteirosNoDocumento(video.roteiro).length;
                                    return n > 0 ? (
                                      <span className={`inline-flex flex-shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${isEscalado ? "bg-primary-foreground/20 text-primary-foreground" : "bg-blue-500/15 text-blue-600 dark:text-blue-300"}`}>
                                        <FileText className="h-3 w-3" />{rotuloRoteiros(n)}
                                      </span>
                                    ) : <FileText className={`h-3.5 w-3.5 flex-shrink-0 ${isEscalado ? "text-primary-foreground" : "text-blue-500"}`} />;
                                  })()}
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteVideoKanban(video.id);
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>
                            )}
                          </Draggable>
                        );
                      })}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            ))}
          </div>
        </DragDropContext>
      )}

      {/* Vídeos que performaram */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between py-3">
          <CardTitle className="text-base">Vídeos que performaram</CardTitle>
          <div className="flex gap-2">
            {selectedVideos.length > 0 && (
              <Button onClick={handleEscalar} size="sm" className="gap-2">
                <Sparkles className="h-4 w-4" />
                Escalar ({selectedVideos.length})
              </Button>
            )}
            <Dialog open={dialogRefOpen} onOpenChange={setDialogRefOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm">
                  <Plus className="h-4 w-4 mr-1" />
                  Adicionar
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Adicionar vídeo de referência</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <Input
                    placeholder="Título do vídeo"
                    value={novoVideoRef.titulo}
                    onChange={e => setNovoVideoRef(prev => ({ ...prev, titulo: e.target.value }))}
                  />
                  <Input
                    placeholder="Link do vídeo (opcional)"
                    value={novoVideoRef.link_video}
                    onChange={e => setNovoVideoRef(prev => ({ ...prev, link_video: e.target.value }))}
                  />
                  <Input
                    placeholder="URL da thumbnail (opcional)"
                    value={novoVideoRef.thumbnail_url}
                    onChange={e => setNovoVideoRef(prev => ({ ...prev, thumbnail_url: e.target.value }))}
                  />
                  <Button onClick={handleAddVideoRef} className="w-full">Adicionar</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {videosReferencia.length === 0 ? (
            <p className="text-center text-muted-foreground py-4 text-sm">
              Nenhum vídeo adicionado ainda
            </p>
          ) : (
            <div className="flex w-0 min-w-full gap-3 overflow-x-auto overscroll-x-contain pb-2">
              {videosReferencia.map((video) => (
                <div
                  key={video.id}
                  className={`relative flex-shrink-0 w-32 group ${
                    selectedVideos.includes(video.id) ? "ring-2 ring-primary rounded-lg" : ""
                  }`}
                >
                  <div 
                    className={`aspect-square bg-muted rounded-lg overflow-hidden relative ${
                      video.link_video ? "cursor-pointer hover:opacity-90 transition-opacity" : ""
                    }`}
                    onClick={() => {
                      if (video.link_video) {
                        void abrirLinkExterno(video.link_video);
                      }
                    }}
                  >
                    {video.thumbnail_url ? (
                      <img 
                        src={video.thumbnail_url} 
                        alt={video.titulo}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-pink-500/20 to-purple-500/20">
                        <Instagram className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    
                    <div 
                      className="absolute top-1.5 left-1.5 cursor-pointer z-10"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleVideoSelection(video.id);
                      }}
                    >
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                        selectedVideos.includes(video.id) 
                          ? "bg-primary border-primary" 
                          : "bg-background/80 border-muted-foreground/50 hover:border-primary/50"
                      }`}>
                        {selectedVideos.includes(video.id) && (
                          <Check className="h-3 w-3 text-primary-foreground" />
                        )}
                      </div>
                    </div>

                    <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="flex justify-end">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-5 w-5 text-white hover:bg-white/20"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteVideoRef(video.id);
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs font-medium line-clamp-2 leading-tight">{video.titulo}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      </>}

      {/* Modal de novas ideias */}
      <Dialog open={showIdeiasModal} onOpenChange={setShowIdeiasModal}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Novas ideias de conteúdo</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto flex-1 pr-2 max-h-[55vh]">
            {novasIdeias.map((ideia, index) => (
              <div key={index} className="p-4 border rounded-lg bg-muted/30 space-y-4 relative">
                <Button
                  size="icon"
                  variant="ghost"
                  className="absolute top-2 right-2 h-7 w-7 text-muted-foreground hover:text-destructive"
                  onClick={() => {
                    if (novasIdeias.length > 1) {
                      setNovasIdeias((prev) => prev.filter((_, i) => i !== index));
                    }
                  }}
                  disabled={novasIdeias.length === 1}
                >
                  <X className="h-4 w-4" />
                </Button>

                <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr] gap-4 pr-8">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Headline</Label>
                    <SlashCommandInput
                      clienteId={clienteId}
                      value={ideia.headline}
                      onValueChange={(val) => updateIdeia(index, "headline", val)}
                      placeholder="Ex: 3 livros para ler (use / para inserir do núcleo)"
                      className="h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Link</Label>
                    <Input
                      value={ideia.link}
                      onChange={(e) => updateIdeia(index, "link", e.target.value)}
                      placeholder="https://..."
                      type="url"
                      className="h-10"
                    />
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr] gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Qual plataforma?</Label>
                    <RadioGroup
                      value={ideia.plataforma}
                      onValueChange={(value) => updateIdeia(index, "plataforma", value)}
                      className="flex gap-4 pt-1"
                    >
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="instagram" id={`ig-vertical-${index}`} />
                        <Label htmlFor={`ig-vertical-${index}`} className="flex items-center gap-1 cursor-pointer text-xs">
                          <div className="w-4 h-4 rounded bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400 flex items-center justify-center">
                            <Instagram className="h-2.5 w-2.5 text-white" />
                          </div>
                          Instagram
                        </Label>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <RadioGroupItem value="youtube" id={`yt-vertical-${index}`} />
                        <Label htmlFor={`yt-vertical-${index}`} className="flex items-center gap-1 cursor-pointer text-xs">
                          <div className="w-4 h-4 rounded bg-red-600 flex items-center justify-center">
                            <Youtube className="h-2.5 w-2.5 text-white" />
                          </div>
                          Youtube
                        </Label>
                      </div>
                    </RadioGroup>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Descrição (opcional)</Label>
                    <Textarea
                      value={ideia.descricao}
                      onChange={(e) => updateIdeia(index, "descricao", e.target.value)}
                      placeholder="Descreva a ideia..."
                      rows={2}
                      className="resize-none"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Button
            variant="outline"
            className="w-full"
            onClick={() => setNovasIdeias((prev) => [...prev, createEmptyIdeia()])}
          >
            <Plus className="h-4 w-4 mr-2" />
            Adicionar mais uma linha
          </Button>

          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button variant="outline" onClick={() => { setShowIdeiasModal(false); setNovasIdeias(createEmptyIdeias()); }}>
              Cancelar
            </Button>
            <Button onClick={adicionarIdeias}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Escalar */}
      <Dialog open={showEscalarModal} onOpenChange={(open) => { 
        setShowEscalarModal(open); 
        if (!open) { setEscalarItems([]); setEscalarTabAtivo(0); }
      }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-500" />
              Escalar vídeos
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {escalarItems.length > 1 && (
              <div className="flex flex-wrap gap-2 pb-2 border-b">
                {escalarItems.map((item, index) => (
                  <button
                    key={item.id}
                    onClick={() => setEscalarTabAtivo(index)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors truncate max-w-[180px] ${
                      escalarTabAtivo === index
                        ? "bg-amber-500 text-white"
                        : "bg-muted hover:bg-muted/80 text-muted-foreground"
                    }`}
                  >
                    {item.tituloOriginal.length > 20 
                      ? item.tituloOriginal.substring(0, 20) + "..." 
                      : item.tituloOriginal}
                  </button>
                ))}
              </div>
            )}

            {escalarItems[escalarTabAtivo] && (
              <div className="space-y-4 p-4 rounded-lg border bg-muted/30">
                <div>
                  <Label className="text-sm text-muted-foreground">Headline original</Label>
                  <p className="font-medium text-base mt-1">
                    {escalarItems[escalarTabAtivo].tituloOriginal}
                  </p>
                </div>
                <div>
                  <Label className="text-sm font-medium">Nova headline</Label>
                  <SlashCommandInput
                    clienteId={clienteId}
                    value={escalarItems[escalarTabAtivo].novaHeadline}
                    onValueChange={(val) => updateEscalarHeadline(escalarTabAtivo, val)}
                    placeholder="Digite a nova headline... (use / para inserir do núcleo)"
                    className="mt-1"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => { 
                setShowEscalarModal(false); 
                setEscalarItems([]); 
                setEscalarTabAtivo(0); 
              }}>
                Cancelar
              </Button>
              <Button 
                onClick={handleSalvarEscalar}
                className="bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-600 hover:to-yellow-600 text-white"
              >
                <Sparkles className="h-4 w-4 mr-1" />
                Criar ideias ({escalarItems.length})
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Video Detail Panel */}
      <VideoDetailPanel
        video={selectedVideo}
        open={!!selectedVideo}
        onClose={() => fecharRoteiro()}
        onSave={handleSaveVideo}
        onAutoSave={handleAutoSaveVideo}
        onDelete={handleDeleteVideoKanban}
        relatedVideos={relatedVideosForSelected}
        onSelectVideo={openDetailPanel}
        tags={tags}
        videoTags={editVideoTags}
        onTagToggle={toggleVideoTag}
        platform="vertical"
      />

      {/* Criar Roteiros Modal */}
      <CriarRoteirosModal
        videos={getVideosForRoteiro()}
        open={showCriarRoteirosModal}
        onClose={() => setShowCriarRoteirosModal(false)}
        onComplete={handleCriarRoteirosComplete}
        clienteId={clienteId}
        tableName="videos_vertical"
      />
    </div>
  );
}
