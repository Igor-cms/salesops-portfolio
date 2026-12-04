import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { 
  Plus, 
  Mail,
  Send,
  RefreshCw,
  FileText,
  Handshake,
  RotateCcw,
  MoreHorizontal,
  Trash2,
  Copy,
  Layers,
  Pencil,
  User,
  ChevronDown,
  ChevronUp,
  Search,
  ThumbsUp,
} from 'lucide-react';

interface EmailTemplate {
  id: string;
  client_id: string;
  canvas_id: string | null;
  stage_config_id: string | null;
  category: string;
  title: string;
  subject_line: string | null;
  body_template: string;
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

interface CanvasEmailTemplatesProps {
  clientId: string;
  pipelineId: string;
}

const CATEGORIES = [
  { value: 'outreach', label: 'Prospecção', icon: Send, color: 'text-blue-500' },
  { value: 'follow_up', label: 'Follow-up', icon: RefreshCw, color: 'text-yellow-500' },
  { value: 'proposal', label: 'Proposta', icon: FileText, color: 'text-green-500' },
  { value: 'closing', label: 'Fechamento', icon: Handshake, color: 'text-purple-500' },
  { value: 'reengagement', label: 'Reengajamento', icon: RotateCcw, color: 'text-orange-500' },
  { value: 'other', label: 'Outros', icon: MoreHorizontal, color: 'text-gray-500' },
];

const copyAsPlainText = (text: string) => {
  const plainText = text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/^[-*]\s/gm, '• ')
    .trim();
  navigator.clipboard.writeText(plainText);
  toast.success('Texto copiado!');
};

const renderFormattedText = (text: string) => {
  const lines = text.split('\n');
  return lines.map((line, lineIndex) => {
    const parts: React.ReactNode[] = [];
    let keyIndex = 0;
    const regex = /(\*\*(.+?)\*\*)|(\*(.+?)\*)/g;
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        parts.push(line.substring(lastIndex, match.index));
      }
      if (match[1]) {
        parts.push(<strong key={`${lineIndex}-${keyIndex++}`}>{match[2]}</strong>);
      } else if (match[3]) {
        parts.push(<em key={`${lineIndex}-${keyIndex++}`}>{match[4]}</em>);
      }
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < line.length) {
      parts.push(line.substring(lastIndex));
    }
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

export function CanvasEmailTemplates({ clientId, pipelineId }: CanvasEmailTemplatesProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [stages, setStages] = useState<StageConfig[]>([]);
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedStageFilter, setSelectedStageFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTemplate, setNewTemplate] = useState({
    category: 'outreach',
    title: '',
    subject_line: '',
    body_template: '',
    stage_config_id: '',
  });
  const [editForm, setEditForm] = useState({
    category: 'outreach',
    title: '',
    subject_line: '',
    body_template: '',
    stage_config_id: '',
  });
  const [expandedTemplates, setExpandedTemplates] = useState<Set<string>>(new Set());

  const toggleExpanded = (templateId: string) => {
    setExpandedTemplates(prev => {
      const next = new Set(prev);
      if (next.has(templateId)) {
        next.delete(templateId);
      } else {
        next.add(templateId);
      }
      return next;
    });
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const { data: templateData, error: templateError } = await supabase
        .from('canvas_email_templates')
        .select(`
          *,
          profiles:created_by (
            full_name,
            email
          )
        `)
        .eq('client_id', clientId)
        .order('use_count', { ascending: false });

      if (templateError) throw templateError;
      setTemplates((templateData || []) as unknown as EmailTemplate[]);

      const { data: stageRaw, error: stageError } = await supabase
        .from('pipedrive_stages')
        .select('pipedrive_id, name, stage_order')
        .eq('client_id', clientId)
        .eq('pipeline_id', pipelineId)
        .order('stage_order', { ascending: true });

      if (stageError) throw stageError;
      const stageData: StageConfig[] = (stageRaw || []).map(s => ({
        id: s.pipedrive_id,
        pipedrive_stage_id: s.pipedrive_id,
        stage_name: s.name,
        stage_order: s.stage_order,
      }));

      setStages(stageData);
    } catch (error) {
      console.error('Error fetching email templates:', error);
      toast.error('Erro ao carregar email templates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [clientId, pipelineId]);

  const handleCreate = async () => {
    if (!newTemplate.title.trim()) {
      toast.error('Título é obrigatório');
      return;
    }
    if (!newTemplate.body_template.trim()) {
      toast.error('Corpo do email é obrigatório');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('canvas_email_templates')
        .insert({
          client_id: clientId,
          category: newTemplate.category,
          title: newTemplate.title,
          subject_line: newTemplate.subject_line || null,
          body_template: newTemplate.body_template,
          stage_config_id: newTemplate.stage_config_id || null,
          created_by: user?.id,
        })
        .select()
        .single();

      if (error) throw error;

      setTemplates(prev => [data, ...prev]);
      setNewTemplate({ category: 'outreach', title: '', subject_line: '', body_template: '', stage_config_id: '' });
      setShowNewDialog(false);
      toast.success('Email Template adicionado!');
    } catch (error) {
      console.error('Error creating email template:', error);
      toast.error('Erro ao criar email template');
    }
  };

  const handleIncrementUse = async (templateId: string) => {
    const template = templates.find(t => t.id === templateId);
    if (!template) return;

    try {
      const { error } = await supabase
        .from('canvas_email_templates')
        .update({ use_count: template.use_count + 1 })
        .eq('id', templateId);

      if (error) throw error;

      setTemplates(prev => prev.map(t => 
        t.id === templateId ? { ...t, use_count: t.use_count + 1 } : t
      ));
      toast.success('Uso registrado!');
    } catch (error) {
      console.error('Error updating use count:', error);
    }
  };

  const handleDelete = async (templateId: string) => {
    try {
      const { error } = await supabase
        .from('canvas_email_templates')
        .delete()
        .eq('id', templateId);

      if (error) throw error;

      setTemplates(prev => prev.filter(t => t.id !== templateId));
      toast.success('Email Template removido!');
    } catch (error) {
      console.error('Error deleting email template:', error);
      toast.error('Erro ao remover email template');
    }
  };

  const handleOpenEdit = (template: EmailTemplate) => {
    setEditingTemplate(template);
    setEditForm({
      category: template.category,
      title: template.title,
      subject_line: template.subject_line || '',
      body_template: template.body_template,
      stage_config_id: template.stage_config_id || '',
    });
    setShowEditDialog(true);
  };

  const handleUpdate = async () => {
    if (!editingTemplate) return;
    if (!editForm.title.trim()) {
      toast.error('Título é obrigatório');
      return;
    }
    if (!editForm.body_template.trim()) {
      toast.error('Corpo do email é obrigatório');
      return;
    }

    try {
      const { data, error } = await supabase
        .from('canvas_email_templates')
        .update({
          category: editForm.category,
          title: editForm.title,
          subject_line: editForm.subject_line || null,
          body_template: editForm.body_template,
          stage_config_id: editForm.stage_config_id || null,
        })
        .eq('id', editingTemplate.id)
        .select();

      if (error) throw error;

      if (!data || data.length === 0) {
        toast.error('Não foi possível atualizar. Verifique suas permissões.');
        return;
      }

      setTemplates(prev => prev.map(t => t.id === editingTemplate.id ? data[0] : t));
      setShowEditDialog(false);
      setEditingTemplate(null);
      toast.success('Email Template atualizado!');
    } catch (error) {
      console.error('Error updating email template:', error);
      toast.error('Erro ao atualizar email template');
    }
  };

  const filteredTemplates = templates.filter(t => {
    const matchesCategory = !selectedCategory || t.category === selectedCategory;
    const matchesStage = !selectedStageFilter || t.stage_config_id === selectedStageFilter;
    const searchLower = searchQuery.toLowerCase().trim();
    const matchesSearch = !searchLower || 
      t.title.toLowerCase().includes(searchLower) ||
      (t.subject_line && t.subject_line.toLowerCase().includes(searchLower));
    return matchesCategory && matchesStage && matchesSearch;
  });

  const getCategoryInfo = (category: string) => {
    return CATEGORIES.find(c => c.value === category) || CATEGORIES[CATEGORIES.length - 1];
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
        <h3 className="text-lg font-semibold text-foreground">Email Templates</h3>
        <Dialog open={showNewDialog} onOpenChange={setShowNewDialog}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Novo Template
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Adicionar Email Template</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">Categoria</label>
                  <Select 
                    value={newTemplate.category}
                    onValueChange={(v) => setNewTemplate(prev => ({ ...prev, category: v }))}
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
                    value={newTemplate.stage_config_id || "all"}
                    onValueChange={(v) => setNewTemplate(prev => ({ ...prev, stage_config_id: v === "all" ? "" : v }))}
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
                <label className="text-sm font-medium mb-1 block">Título</label>
                <Input 
                  value={newTemplate.title}
                  onChange={(e) => setNewTemplate(prev => ({ ...prev, title: e.target.value }))}
                  placeholder="Ex: 'Primeiro contato - Cold Email'"
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Linha de Assunto</label>
                <Input 
                  value={newTemplate.subject_line}
                  onChange={(e) => setNewTemplate(prev => ({ ...prev, subject_line: e.target.value }))}
                  placeholder="Ex: 'Oportunidade de parceria - {{empresa}}'"
                />
              </div>
              <div>
                <label className="text-sm font-medium mb-1 block">Corpo do Email</label>
                <Textarea 
                  value={newTemplate.body_template}
                  onChange={(e) => setNewTemplate(prev => ({ ...prev, body_template: e.target.value }))}
                  placeholder="Escreva o corpo do email template..."
                  rows={6}
                />
              </div>
              <Button onClick={handleCreate} className="w-full">
                Adicionar
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Buscar templates por título ou assunto..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Filters */}
      <div className="space-y-2">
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
              const count = templates.filter(t => t.stage_config_id === stage.id).length;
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

        <div className="flex flex-wrap gap-2">
          <Badge 
            variant={selectedCategory === null ? 'default' : 'outline'}
            className="cursor-pointer"
            onClick={() => setSelectedCategory(null)}
          >
            Todas ({templates.length})
          </Badge>
          {CATEGORIES.map(cat => {
            const count = templates.filter(t => t.category === cat.value).length;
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

      {filteredTemplates.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Mail className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2">Nenhum Email Template Registrado</h3>
            <p className="text-muted-foreground mb-4">
              Crie uma biblioteca de templates de email para uso no processo comercial
            </p>
            <Button onClick={() => setShowNewDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Adicionar Primeiro Template
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredTemplates.map((template) => {
            const catInfo = getCategoryInfo(template.category);
            const CategoryIcon = catInfo.icon;
            const stageName = getStageName(template.stage_config_id);
            const isExpanded = expandedTemplates.has(template.id);

            return (
              <Card key={template.id} className="overflow-hidden flex flex-col h-full">
                <Collapsible open={isExpanded} onOpenChange={() => toggleExpanded(template.id)} className="flex flex-col h-full">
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
                        {template.use_count > 0 && (
                          <Badge variant="secondary" className="text-xs">
                            <ThumbsUp className="h-3 w-3 mr-1" />
                            {template.use_count}
                          </Badge>
                        )}
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          onClick={() => handleOpenEdit(template)}
                        >
                          <Pencil className="h-3 w-3 text-muted-foreground hover:text-primary" />
                        </Button>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-6 w-6"
                          onClick={() => handleDelete(template.id)}
                        >
                          <Trash2 className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-3 flex flex-col flex-1">
                    <div className="space-y-3 flex-1">
                      <div className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
                        <User className="h-3 w-3" />
                        <span>
                          {template.profiles 
                            ? `Criado por: ${template.profiles.full_name || template.profiles.email}` 
                            : 'Autor desconhecido'}
                        </span>
                      </div>

                      {/* Title */}
                      <p className="text-sm font-semibold text-foreground">{template.title}</p>

                      {/* Subject line */}
                      {template.subject_line && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground font-medium">Assunto:</span>
                          <p className={`text-sm text-foreground/80 italic ${!isExpanded ? 'line-clamp-1' : ''}`}>
                            {template.subject_line}
                          </p>
                        </div>
                      )}

                      {/* Collapsible body */}
                      <CollapsibleContent className="space-y-3">
                        <div className="bg-accent/10 rounded-lg p-3 relative group border border-border/50">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Mail className="h-3 w-3" />
                              <span>Corpo do Email</span>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 opacity-0 group-hover:opacity-100 transition-opacity"
                              onClick={() => copyAsPlainText(template.body_template)}
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              <span className="text-xs">Copiar</span>
                            </Button>
                          </div>
                          <div className="text-sm text-foreground/90">
                            {renderFormattedText(template.body_template)}
                          </div>
                        </div>

                        <div className="flex gap-2 pt-2">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            className="flex-1"
                            onClick={() => handleIncrementUse(template.id)}
                          >
                            <ThumbsUp className="h-3 w-3 mr-2" />
                            Usei Este Template
                          </Button>
                          {template.subject_line && (
                            <Button 
                              variant="secondary" 
                              size="sm"
                              onClick={() => copyAsPlainText(template.subject_line!)}
                            >
                              <Copy className="h-3 w-3 mr-1" />
                              Copiar Assunto
                            </Button>
                          )}
                          <Button 
                            variant="secondary" 
                            size="sm"
                            onClick={() => copyAsPlainText(template.body_template)}
                          >
                            <Copy className="h-3 w-3 mr-1" />
                            Copiar Corpo
                          </Button>
                        </div>
                      </CollapsibleContent>
                    </div>

                    <div className="mt-auto pt-3 space-y-2">
                      <CollapsibleTrigger asChild>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          className="w-full text-primary hover:text-primary/80"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-4 w-4 mr-2" />
                              Ocultar email
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-4 w-4 mr-2" />
                              Ver email completo
                            </>
                          )}
                        </Button>
                      </CollapsibleTrigger>

                      {!isExpanded && (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          className="w-full"
                          onClick={() => handleIncrementUse(template.id)}
                        >
                          <ThumbsUp className="h-3 w-3 mr-2" />
                          Usei Este Template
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
            <DialogTitle>Editar Email Template</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1 block">Categoria</label>
                <Select 
                  value={editForm.category}
                  onValueChange={(v) => setEditForm(prev => ({ ...prev, category: v }))}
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
              <label className="text-sm font-medium mb-1 block">Título</label>
              <Input 
                value={editForm.title}
                onChange={(e) => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                placeholder="Título do template"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Linha de Assunto</label>
              <Input 
                value={editForm.subject_line}
                onChange={(e) => setEditForm(prev => ({ ...prev, subject_line: e.target.value }))}
                placeholder="Linha de assunto do email"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Corpo do Email</label>
              <Textarea 
                value={editForm.body_template}
                onChange={(e) => setEditForm(prev => ({ ...prev, body_template: e.target.value }))}
                placeholder="Corpo do email template..."
                rows={6}
              />
            </div>
            <Button onClick={handleUpdate} className="w-full">
              Salvar Alterações
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
