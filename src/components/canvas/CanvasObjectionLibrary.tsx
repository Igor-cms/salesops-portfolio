import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { 
  Plus, 
  MessageSquare,
  DollarSign,
  Clock,
  Users,
  AlertCircle,
  HelpCircle,
  ThumbsUp,
  Trash2,
  Copy,
  Layers,
  MoreHorizontal,
  Pencil,
  User,
  ChevronDown,
  ChevronUp,
  Search,
} from 'lucide-react';

interface TalkTrack {
  id: string;
  canvas_id: string;
  stage_config_id: string | null;
  objection_category: string;
  objection_text: string;
  response_template: string | null;
  effectiveness_score: number | null;
  use_count: number;
  created_by: string | null;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string;
  } | null;
}

interface StageConfig {
  id: string;
  pipedrive_stage_id: string;
  stage_name: string;
  stage_order: number;
}

interface CanvasObjectionLibraryProps {
  clientId: string;
}

const CATEGORIES = [
  { value: 'price', label: 'Preço', icon: DollarSign, color: 'text-yellow-500' },
  { value: 'timing', label: 'Timing', icon: Clock, color: 'text-blue-500' },
  { value: 'competition', label: 'Concorrência', icon: Users, color: 'text-red-500' },
  { value: 'authority', label: 'Autoridade', icon: AlertCircle, color: 'text-purple-500' },
  { value: 'need', label: 'Necessidade', icon: HelpCircle, color: 'text-green-500' },
  { value: 'other', label: 'Outros', icon: MoreHorizontal, color: 'text-gray-500' },
];

// Split response into individual messages (by blank lines)
const splitIntoMessages = (text: string): string[] => {
  return text
    .split(/\n\s*\n/) // Split by blank lines
    .map(msg => msg.trim())
    .filter(msg => msg.length > 0);
};

// Copy text as plain text (remove markdown formatting)
const copyAsPlainText = (text: string) => {
  const plainText = text
    .replace(/\*\*(.+?)\*\*/g, '$1') // Remove bold
    .replace(/\*(.+?)\*/g, '$1')     // Remove italic
    .replace(/^[-*]\s/gm, '• ')      // Normalize bullets
    .trim();
  navigator.clipboard.writeText(plainText);
  toast.success('Mensagem copiada!');
};

// Helper function to render simple markdown formatting
const renderFormattedText = (text: string) => {
  // Split by lines first to preserve line breaks
  const lines = text.split('\n');
  
  return lines.map((line, lineIndex) => {
    // Process bold and italic in the line
    const parts: React.ReactNode[] = [];
    let keyIndex = 0;
    
    // Pattern for bold (**text**) and italic (*text*)
    const regex = /(\*\*(.+?)\*\*)|(\*(.+?)\*)/g;
    let lastIndex = 0;
    let match;
    
    while ((match = regex.exec(line)) !== null) {
      // Add text before the match
      if (match.index > lastIndex) {
        parts.push(line.substring(lastIndex, match.index));
      }
      
      if (match[1]) {
        // Bold match
        parts.push(<strong key={`${lineIndex}-${keyIndex++}`}>{match[2]}</strong>);
      } else if (match[3]) {
        // Italic match
        parts.push(<em key={`${lineIndex}-${keyIndex++}`}>{match[4]}</em>);
      }
      
      lastIndex = regex.lastIndex;
    }
    
    // Add remaining text
    if (lastIndex < line.length) {
      parts.push(line.substring(lastIndex));
    }
    
    // If no formatting found, just use the line
    if (parts.length === 0) {
      parts.push(line);
    }
    
    return (
      <span key={lineIndex}>
        {parts}
        {lineIndex < lines.length - 1 && <br />}
      </span>
    );
  });
};

export function CanvasObjectionLibrary({ clientId }: CanvasObjectionLibraryProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [talkTracks, setTalkTracks] = useState<TalkTrack[]>([]);
  const [stages, setStages] = useState<StageConfig[]>([]);
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editingTrack, setEditingTrack] = useState<TalkTrack | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedStageFilter, setSelectedStageFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTalkTrack, setNewTalkTrack] = useState({
    objection_category: 'price',
    objection_text: '',
    response_template: '',
    stage_config_id: '',
  });
  const [editForm, setEditForm] = useState({
    objection_category: 'price',
    objection_text: '',
    response_template: '',
    stage_config_id: '',
  });
  const [expandedTracks, setExpandedTracks] = useState<Set<string>>(new Set());

  const toggleExpanded = (trackId: string) => {
    setExpandedTracks(prev => {
      const next = new Set(prev);
      if (next.has(trackId)) {
        next.delete(trackId);
      } else {
        next.add(trackId);
      }
      return next;
    });
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      // Fetch talk tracks
      const { data: trackData, error: trackError } = await supabase
        .from('canvas_objections')
        .select(`
          *,
          profiles:created_by (
            full_name,
            email
          )
        `)
        .eq('client_id', clientId)
        .order('use_count', { ascending: false });

      if (trackError) throw trackError;
      setTalkTracks((trackData || []) as unknown as TalkTrack[]);

      // Fetch all canvases for this client, then all stages
      const { data: canvasData } = await supabase
        .from('sales_model_canvas')
        .select('id')
        .eq('client_id', clientId)
        .eq('is_active', true as any);

      const canvasIds = (canvasData || []).map(c => c.id);
      let stageData: StageConfig[] = [];
      if (canvasIds.length > 0) {
        const { data, error: stageError } = await supabase
          .from('canvas_stage_config')
          .select('id, pipedrive_stage_id, stage_name, stage_order')
          .in('canvas_id', canvasIds)
          .order('stage_order', { ascending: true });
        if (stageError) throw stageError;
        stageData = data || [];
      }

      setStages(stageData);
    } catch (error) {
      console.error('Error fetching talk tracks:', error);
      toast.error('Erro ao carregar talk tracks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [clientId]);

  const handleCreate = async () => {
    if (!newTalkTrack.objection_text.trim()) {
      toast.error('Texto do talk track é obrigatório');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('canvas_objections')
        .insert({
          client_id: clientId,
          objection_category: newTalkTrack.objection_category,
          objection_text: newTalkTrack.objection_text,
          response_template: newTalkTrack.response_template || null,
          stage_config_id: newTalkTrack.stage_config_id || null,
          created_by: user?.id,
        })
        .select()
        .single();

      if (error) throw error;

      setTalkTracks(prev => [data, ...prev]);
      setNewTalkTrack({ objection_category: 'price', objection_text: '', response_template: '', stage_config_id: '' });
      setShowNewDialog(false);
      toast.success('Talk Track adicionado!');
    } catch (error) {
      console.error('Error creating talk track:', error);
      toast.error('Erro ao criar talk track');
    }
  };

  const handleIncrementUse = async (trackId: string) => {
    const track = talkTracks.find(t => t.id === trackId);
    if (!track) return;

    try {
      const { error } = await supabase
        .from('canvas_objections')
        .update({ use_count: track.use_count + 1 })
        .eq('id', trackId);

      if (error) throw error;

      setTalkTracks(prev => prev.map(t => 
        t.id === trackId ? { ...t, use_count: t.use_count + 1 } : t
      ));
      toast.success('Uso registrado!');
    } catch (error) {
      console.error('Error updating use count:', error);
    }
  };

  const handleCopyResponse = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Resposta copiada!');
  };

  const handleDelete = async (trackId: string) => {
    try {
      const { error } = await supabase
        .from('canvas_objections')
        .delete()
        .eq('id', trackId);

      if (error) throw error;

      setTalkTracks(prev => prev.filter(t => t.id !== trackId));
      toast.success('Talk Track removido!');
    } catch (error) {
      console.error('Error deleting talk track:', error);
      toast.error('Erro ao remover talk track');
    }
  };

  const handleOpenEdit = (track: TalkTrack) => {
    setEditingTrack(track);
    setEditForm({
      objection_category: track.objection_category,
      objection_text: track.objection_text,
      response_template: track.response_template || '',
      stage_config_id: track.stage_config_id || '',
    });
    setShowEditDialog(true);
  };

  const handleUpdate = async () => {
    if (!editingTrack) return;
    if (!editForm.objection_text.trim()) {
      toast.error('Texto do talk track é obrigatório');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('canvas_objections')
        .update({
          objection_category: editForm.objection_category,
          objection_text: editForm.objection_text,
          response_template: editForm.response_template || null,
          stage_config_id: editForm.stage_config_id || null,
        })
        .eq('id', editingTrack.id)
        .select();

      if (error) throw error;

      if (!data || data.length === 0) {
        toast.error('Não foi possível atualizar. Verifique suas permissões.');
        return;
      }

      setTalkTracks(prev => prev.map(t => t.id === editingTrack.id ? data[0] : t));
      setShowEditDialog(false);
      setEditingTrack(null);
      toast.success('Talk Track atualizado!');
    } catch (error) {
      console.error('Error updating talk track:', error);
      toast.error('Erro ao atualizar talk track');
    }
  };

  const filteredTalkTracks = talkTracks.filter(t => {
    const matchesCategory = !selectedCategory || t.objection_category === selectedCategory;
    const matchesStage = !selectedStageFilter || t.stage_config_id === selectedStageFilter;
    
    // Busca por texto apenas na objeção
    const searchLower = searchQuery.toLowerCase().trim();
    const matchesSearch = !searchLower || 
      t.objection_text.toLowerCase().includes(searchLower);
    
    return matchesCategory && matchesStage && matchesSearch;
  });

  const getCategoryInfo = (category: string) => {
    return CATEGORIES.find(c => c.value === category) || CATEGORIES[0];
  };

  const getStageName = (stageConfigId: string | null) => {
    if (!stageConfigId) return null;
    return stages.find(s => s.id === stageConfigId)?.stage_name || null;
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold text-foreground">Talk Tracks</h3>
        <Dialog open={showNewDialog} onOpenChange={setShowNewDialog}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Novo Talk Track
            </Button>
          </DialogTrigger>
           <DialogContent>
            <DialogHeader>
              <DialogTitle>Adicionar Talk Track</DialogTitle>
            </DialogHeader>
            <div className="overflow-y-auto max-h-[60vh] space-y-4 mt-4 pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Categoria</label>
                  <Select 
                    value={newTalkTrack.objection_category}
                    onValueChange={(v) => setNewTalkTrack(prev => ({ ...prev, objection_category: v }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map(cat => (
                        <SelectItem key={cat.value} value={cat.value}>
                          <span className="flex items-center gap-2">
                            <cat.icon className={`h-4 w-4 ${cat.color}`} />
                            {cat.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Etapa do Funil</label>
                  <Select 
                    value={newTalkTrack.stage_config_id || "all"}
                    onValueChange={(v) => setNewTalkTrack(prev => ({ ...prev, stage_config_id: v === "all" ? "" : v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a etapa" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas as etapas</SelectItem>
                      {stages.map(stage => (
                        <SelectItem key={stage.id} value={stage.id}>
                          {stage.stage_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Objeção / Situação</label>
                <Textarea 
                  value={newTalkTrack.objection_text}
                  onChange={(e) => setNewTalkTrack(prev => ({ ...prev, objection_text: e.target.value }))}
                  placeholder="Ex: 'O preço está muito alto para nosso orçamento'"
                  rows={2}
                  className="max-h-[200px] overflow-y-auto"
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Resposta Sugerida</label>
                <Textarea 
                  value={newTalkTrack.response_template}
                  onChange={(e) => setNewTalkTrack(prev => ({ ...prev, response_template: e.target.value }))}
                  placeholder="Template de resposta para esta situação..."
                  rows={4}
                  className="max-h-[200px] overflow-y-auto"
                />
              </div>
            </div>
            <Button onClick={handleCreate} className="w-full mt-2">
              Adicionar
            </Button>
          </DialogContent>
      </Dialog>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar objeções..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
      </div>

      {/* Filters */}
      <div className="space-y-2">
        {/* Stage filter */}
        {stages.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Badge 
              variant={selectedStageFilter === null ? 'default' : 'outline'}
              className="cursor-pointer"
              onClick={() => setSelectedStageFilter(null)}
            >
              <Layers className="h-3 w-3 mr-1" />
              Todas Etapas
            </Badge>
            {stages.map(stage => {
              const count = talkTracks.filter(t => t.stage_config_id === stage.id).length;
              return (
                <Badge 
                  key={stage.id}
                  variant={selectedStageFilter === stage.id ? 'default' : 'outline'}
                  className="cursor-pointer"
                  onClick={() => setSelectedStageFilter(stage.id)}
                >
                  {stage.stage_name} ({count})
                </Badge>
              );
            })}
          </div>
        )}

        {/* Category filters */}
        <div className="flex flex-wrap gap-2">
          <Badge 
            variant={selectedCategory === null ? 'default' : 'outline'}
            className="cursor-pointer"
            onClick={() => setSelectedCategory(null)}
          >
            Todas ({talkTracks.length})
          </Badge>
          {CATEGORIES.map(cat => {
            const count = talkTracks.filter(t => t.objection_category === cat.value).length;
            return (
              <Badge 
                key={cat.value}
                variant={selectedCategory === cat.value ? 'default' : 'outline'}
                className="cursor-pointer"
                onClick={() => setSelectedCategory(cat.value)}
              >
                <cat.icon className={`h-3 w-3 mr-1 ${selectedCategory === cat.value ? '' : cat.color}`} />
                {cat.label} ({count})
              </Badge>
            );
          })}
        </div>
      </div>

      {filteredTalkTracks.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <MessageSquare className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">Nenhum Talk Track Registrado</h3>
            <p className="text-muted-foreground mb-4">
              Crie uma biblioteca de situações comuns e respostas eficazes
            </p>
            <Button onClick={() => setShowNewDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Adicionar Primeiro Talk Track
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredTalkTracks.map((track) => {
            const catInfo = getCategoryInfo(track.objection_category);
            const CategoryIcon = catInfo.icon;
            const stageName = getStageName(track.stage_config_id);
            const isExpanded = expandedTracks.has(track.id);
            const messages = track.response_template ? splitIntoMessages(track.response_template) : [];

            return (
              <Card key={track.id} className="overflow-hidden flex flex-col h-full">
                <Collapsible open={isExpanded} onOpenChange={() => toggleExpanded(track.id)} className="flex flex-col h-full">
                  <CardHeader className="py-3 bg-secondary/30">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <CategoryIcon className={`h-4 w-4 ${catInfo.color}`} />
                        <Badge variant="outline" className="text-xs">{catInfo.label}</Badge>
                        {stageName && (
                          <Badge variant="secondary" className="text-xs">
                            <Layers className="h-3 w-3 mr-1" />
                            {stageName}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {track.use_count > 0 && (
                          <Badge variant="secondary" className="text-xs">
                            <ThumbsUp className="h-3 w-3 mr-1" />
                            {track.use_count}
                          </Badge>
                        )}
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          onClick={() => handleOpenEdit(track)}
                        >
                          <Pencil className="h-3 w-3 text-muted-foreground hover:text-primary" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          onClick={() => handleDelete(track.id)}
                        >
                          <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-3 flex flex-col flex-1">
                    {/* Top content area */}
                    <div className="space-y-3 flex-1">
                      {/* Author */}
                      <div className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
                        <User className="h-3 w-3" />
                        <span>
                          {track.profiles 
                            ? `Sugerido por: ${track.profiles.full_name || track.profiles.email}` 
                            : 'Autor desconhecido'}
                        </span>
                      </div>

                      {/* Objection text - truncated when collapsed */}
                      <div>
                        <p className={`text-sm font-medium text-foreground/90 italic ${!isExpanded ? 'line-clamp-2' : ''}`}>
                          "{track.objection_text}"
                        </p>
                      </div>

                      {/* Collapsible content - individual message bubbles */}
                      <CollapsibleContent className="space-y-3">
                        {messages.map((message, index) => (
                          <div 
                            key={index} 
                            className="bg-accent/10 rounded-lg p-3 relative group border border-border/50"
                          >
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <MessageSquare className="h-3 w-3" />
                                <span>Mensagem {index + 1}</span>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 opacity-0 group-hover:opacity-100 transition-opacity"
                                onClick={() => copyAsPlainText(message)}
                              >
                                <Copy className="h-3 w-3 mr-1" />
                                <span className="text-xs">Copiar</span>
                              </Button>
                            </div>
                            <div className="text-sm text-foreground/90">
                              {renderFormattedText(message)}
                            </div>
                          </div>
                        ))}

                        {/* Action buttons when expanded */}
                        <div className="flex gap-2 pt-2">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="flex-1"
                            onClick={() => handleIncrementUse(track.id)}
                          >
                            <ThumbsUp className="h-3 w-3 mr-2" />
                            Usei Esta Resposta
                          </Button>
                          <Button 
                            variant="secondary" 
                            size="sm"
                            onClick={() => {
                              copyAsPlainText(track.response_template!);
                              toast.success('Resposta completa copiada!');
                            }}
                          >
                            <Copy className="h-3 w-3 mr-1" />
                            Copiar Tudo
                          </Button>
                        </div>
                      </CollapsibleContent>
                    </div>

                    {/* Bottom buttons - always at bottom */}
                    <div className="mt-auto pt-3 space-y-2">
                      {/* Expand/collapse trigger */}
                      {track.response_template && (
                        <CollapsibleTrigger asChild>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            className="w-full text-primary hover:text-primary/80"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-4 w-4 mr-2" />
                                Ocultar resposta
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-4 w-4 mr-2" />
                                Ver resposta ({messages.length} {messages.length === 1 ? 'mensagem' : 'mensagens'})
                              </>
                            )}
                          </Button>
                        </CollapsibleTrigger>
                      )}

                      {/* Show "use" button when collapsed and has response */}
                      {!isExpanded && track.response_template && (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full"
                          onClick={() => handleIncrementUse(track.id)}
                        >
                          <ThumbsUp className="h-3 w-3 mr-2" />
                          Usei Esta Resposta
                        </Button>
                      )}

                      {/* Show "use" button when no response */}
                      {!track.response_template && (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full"
                          onClick={() => handleIncrementUse(track.id)}
                        >
                          <ThumbsUp className="h-3 w-3 mr-2" />
                          Usei Esta Resposta
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Collapsible>
              </Card>
            );
          })}
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Talk Track</DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto max-h-[60vh] space-y-4 mt-4 pr-1">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">Categoria</label>
                <Select 
                  value={editForm.objection_category}
                  onValueChange={(v) => setEditForm(prev => ({ ...prev, objection_category: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(cat => (
                      <SelectItem key={cat.value} value={cat.value}>
                        <span className="flex items-center gap-2">
                          <cat.icon className={`h-4 w-4 ${cat.color}`} />
                          {cat.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Etapa do Funil</label>
                <Select 
                  value={editForm.stage_config_id || "all"}
                  onValueChange={(v) => setEditForm(prev => ({ ...prev, stage_config_id: v === "all" ? "" : v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a etapa" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as etapas</SelectItem>
                    {stages.map(stage => (
                      <SelectItem key={stage.id} value={stage.id}>
                        {stage.stage_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Objeção / Situação</label>
              <Textarea 
                value={editForm.objection_text}
                onChange={(e) => setEditForm(prev => ({ ...prev, objection_text: e.target.value }))}
                placeholder="Ex: 'O preço está muito alto para nosso orçamento'"
                rows={2}
                className="max-h-[200px] overflow-y-auto"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Resposta Sugerida</label>
              <RichTextEditor 
                value={editForm.response_template}
                onChange={(value) => setEditForm(prev => ({ ...prev, response_template: value }))}
                placeholder="Template de resposta para esta situação..."
                rows={4}
              />
            </div>
          </div>
          <Button onClick={handleUpdate} className="w-full mt-2">
            Salvar Alterações
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
