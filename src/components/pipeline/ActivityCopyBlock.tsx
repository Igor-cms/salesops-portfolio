import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Copy, Edit2, Save, X, ChevronDown, ChevronUp, Plus, FileText } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CadenceStep {
  id: string;
  day_number: number;
  channel: string;
  action_type: string;
  subject: string | null;
  copy_template: string | null;
  call_script: string | null;
  notes: string | null;
  cadence_flow_id: string;
}

interface CadenceProgress {
  id: string;
  deal_id: string;
  cadence_flow_id: string;
  current_step_id: string | null;
  is_active: boolean;
}

interface RecommendedCopy {
  subject?: string;
  body: string;
  source: 'cadence' | 'email_template' | 'custom' | 'fallback';
  channel: string;
}

interface ActivityCopyBlockProps {
  dealId: string;
  activityId: string;
  activityType: string;
  activitySubject: string | null;
  cadenceProgress: CadenceProgress | null;
  cadenceSteps: CadenceStep[];
  clientId: string;
  stageConfigId?: string | null;
}

const TYPE_TO_CHANNEL: Record<string, string> = {
  talk: 'call',
  call: 'call',
  email: 'email',
  instagram: 'instagram',
  linkedin: 'linkedin',
  whatsapp: 'whatsapp',
  meeting: 'meeting',
};

const TITLE_KEYWORDS: [string, string][] = [
  ['email', 'email'],
  ['e-mail', 'email'],
  ['ligar', 'call'],
  ['ligação', 'call'],
  ['call', 'call'],
  ['whatsapp', 'whatsapp'],
  ['wpp', 'whatsapp'],
  ['instagram', 'instagram'],
  ['insta', 'instagram'],
  ['linkedin', 'linkedin'],
];

const SOURCE_LABELS: Record<string, string> = {
  cadence: 'Copy da Cadência',
  email_template: 'Email Template',
  custom: 'Copy Customizada',
  fallback: 'Copy Sugerida',
};

export function ActivityCopyBlock({
  dealId,
  activityId,
  activityType,
  activitySubject,
  cadenceProgress,
  cadenceSteps,
  clientId,
  stageConfigId,
}: ActivityCopyBlockProps) {
  const [recommendedCopy, setRecommendedCopy] = useState<RecommendedCopy | null>(null);
  const [isCustom, setIsCustom] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [expanded, setExpanded] = useState(true);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const resolvedChannel = useCallback(() => {
    const actType = (activityType || 'task').toLowerCase();
    const directChannel = TYPE_TO_CHANNEL[actType];
    if (directChannel) return directChannel;

    // For 'task' type, infer from title
    if (activitySubject) {
      const lower = activitySubject.toLowerCase();
      for (const [keyword, channel] of TITLE_KEYWORDS) {
        if (lower.includes(keyword)) return channel;
      }
    }

    // Use cadence current step channel if available
    if (cadenceProgress?.current_step_id) {
      const currentStep = cadenceSteps.find(s => s.id === cadenceProgress.current_step_id);
      if (currentStep) return currentStep.channel;
    }

    return 'task';
  }, [activityType, activitySubject, cadenceProgress, cadenceSteps]);

  useEffect(() => {
    fetchCopy();
  }, [activityId, cadenceProgress?.current_step_id]);

  const fetchCopy = async () => {
    setLoading(true);
    try {
      // Priority 1: Custom copy saved for this deal+activity
      const { data: customData } = await supabase
        .from('deal_activity_custom_copies')
        .select('*')
        .eq('deal_id', dealId)
        .eq('activity_id', activityId)
        .maybeSingle();

      if (customData) {
        setRecommendedCopy({
          subject: customData.custom_subject || undefined,
          body: customData.custom_copy,
          source: 'custom',
          channel: resolvedChannel(),
        });
        setIsCustom(true);
        setLoading(false);
        return;
      }

      setIsCustom(false);
      const channel = resolvedChannel();

      // Priority 2: Active cadence with current step
      if (cadenceProgress?.is_active && cadenceProgress.current_step_id) {
        const currentStep = cadenceSteps.find(s => s.id === cadenceProgress.current_step_id);
        if (currentStep) {
          // Try to get step copies (A/B versions)
          const { data: stepCopies } = await supabase
            .from('canvas_cadence_step_copies')
            .select('*')
            .eq('step_id', currentStep.id)
            .order('sort_order', { ascending: true })
            .limit(1);

          if (stepCopies && stepCopies.length > 0) {
            const copy = stepCopies[0];
            setRecommendedCopy({
              subject: copy.subject || currentStep.subject || undefined,
              body: copy.copy_template || currentStep.call_script || '',
              source: 'cadence',
              channel: currentStep.channel,
            });
            setLoading(false);
            return;
          }

          // Use step's own template
          const body = currentStep.channel === 'call'
            ? currentStep.call_script
            : currentStep.copy_template;

          if (body) {
            setRecommendedCopy({
              subject: currentStep.subject || undefined,
              body,
              source: 'cadence',
              channel: currentStep.channel,
            });
            setLoading(false);
            return;
          }
        }
      }

      // Priority 3: Match by channel from cadence steps
      if (channel !== 'task' && channel !== 'meeting') {
        const matchingStep = cadenceSteps.find(s => s.channel === channel);
        if (matchingStep) {
          // Try step copies first
          const { data: stepCopies } = await supabase
            .from('canvas_cadence_step_copies')
            .select('*')
            .eq('step_id', matchingStep.id)
            .order('sort_order', { ascending: true })
            .limit(1);

          if (stepCopies && stepCopies.length > 0) {
            setRecommendedCopy({
              subject: stepCopies[0].subject || matchingStep.subject || undefined,
              body: stepCopies[0].copy_template || '',
              source: 'cadence',
              channel: matchingStep.channel,
            });
            setLoading(false);
            return;
          }

          const body = matchingStep.channel === 'call'
            ? matchingStep.call_script
            : matchingStep.copy_template;

          if (body) {
            setRecommendedCopy({
              subject: matchingStep.subject || undefined,
              body,
              source: 'cadence',
              channel: matchingStep.channel,
            });
            setLoading(false);
            return;
          }
        }
      }

      // Priority 4: Email templates
      if (channel === 'email') {
        let query = supabase
          .from('canvas_email_templates')
          .select('subject_line, body_template')
          .eq('client_id', clientId);

        if (stageConfigId) {
          query = query.eq('stage_config_id', stageConfigId);
        }

        const { data: emailTemplates } = await query
          .order('use_count', { ascending: false })
          .limit(1);

        if (emailTemplates && emailTemplates.length > 0) {
          setRecommendedCopy({
            subject: emailTemplates[0].subject_line || undefined,
            body: emailTemplates[0].body_template,
            source: 'email_template',
            channel: 'email',
          });
          setLoading(false);
          return;
        }
      }

      // Priority 5: Fallback — any cadence step with content
      const fallbackStep = cadenceSteps.find(s => {
        return s.copy_template || s.call_script;
      });
      if (fallbackStep) {
        const body = fallbackStep.channel === 'call'
          ? fallbackStep.call_script
          : fallbackStep.copy_template;
        if (body) {
          setRecommendedCopy({
            subject: fallbackStep.subject || undefined,
            body,
            source: 'fallback',
            channel: fallbackStep.channel,
          });
          setLoading(false);
          return;
        }
      }

      // No copy found
      setRecommendedCopy(null);
    } catch (error) {
      console.error('Error fetching activity copy:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (!recommendedCopy) return;
    const text = recommendedCopy.subject
      ? `Assunto: ${recommendedCopy.subject}\n\n${recommendedCopy.body}`
      : recommendedCopy.body;
    navigator.clipboard.writeText(text);
    toast.success('Copy copiada!');
  };

  const handleStartEdit = () => {
    setEditSubject(recommendedCopy?.subject || '');
    setEditBody(recommendedCopy?.body || '');
    setIsEditing(true);
  };

  const handleStartCreate = () => {
    setEditSubject('');
    setEditBody('');
    setCreating(true);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setCreating(false);
  };

  const handleSave = async () => {
    if (!editBody.trim()) {
      toast.error('O corpo da copy não pode estar vazio');
      return;
    }

    try {
      const { error } = await supabase
        .from('deal_activity_custom_copies')
        .upsert({
          deal_id: dealId,
          activity_id: activityId,
          custom_subject: editSubject || null,
          custom_copy: editBody,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'deal_id,activity_id' });

      if (error) throw error;

      setRecommendedCopy({
        subject: editSubject || undefined,
        body: editBody,
        source: 'custom',
        channel: resolvedChannel(),
      });
      setIsCustom(true);
      setIsEditing(false);
      setCreating(false);
      toast.success('Copy salva para este deal!');
    } catch (error) {
      console.error('Error saving custom copy:', error);
      toast.error('Erro ao salvar copy');
    }
  };

  const channel = resolvedChannel();
  const isEmailChannel = channel === 'email';

  if (loading) {
    return (
      <div className="mt-3 pt-3 border-t border-border/50">
        <div className="h-4 w-32 bg-muted animate-pulse rounded" />
      </div>
    );
  }

  // No copy found — show create option
  if (!recommendedCopy && !isEditing) {
    return (
      <div className="mt-3 pt-3 border-t border-border/50">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">Nenhuma copy configurada para este tipo de atividade</p>
          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={handleStartCreate}>
            <Plus className="h-3 w-3" />
            Criar Copy
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground">Copy Recomendada</span>
          {recommendedCopy && (
            <Badge
              variant={isCustom ? 'default' : 'secondary'}
              className="text-[10px] px-1.5 py-0 h-4"
            >
              {SOURCE_LABELS[recommendedCopy.source]}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          {!isEditing && recommendedCopy && (
            <>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleCopy} title="Copiar">
                <Copy className="h-3 w-3" />
              </Button>
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleStartEdit} title="Editar">
                <Edit2 className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {isEditing ? (
        <div className="space-y-2">
          {isEmailChannel && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">Assunto</label>
              <Input
                value={editSubject}
                onChange={(e) => setEditSubject(e.target.value)}
                placeholder="Assunto do email"
                className="h-8 text-sm"
              />
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">
              {isEmailChannel ? 'Corpo' : 'Template'}
            </label>
            <Textarea
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              placeholder="Escreva a copy..."
              rows={5}
              className="text-sm"
            />
          </div>
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-xs gap-1" onClick={handleSave}>
              <Save className="h-3 w-3" />
              Salvar
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={handleCancelEdit}>
              <X className="h-3 w-3" />
              Cancelar
            </Button>
          </div>
        </div>
      ) : expanded && recommendedCopy ? (
        <div className="space-y-1.5">
          {isEmailChannel && recommendedCopy.subject && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground shrink-0">Assunto:</span>
              <span className="text-xs text-foreground truncate">{recommendedCopy.subject}</span>
            </div>
          )}
          <CopyBodyPreview body={recommendedCopy.body} />
        </div>
      ) : null}
    </div>
  );
}

function CopyBodyPreview({ body }: { body: string }) {
  const [showFull, setShowFull] = useState(false);
  const lines = body.split('\n');
  const isLong = lines.length > 5 || body.length > 300;
  const preview = isLong && !showFull
    ? lines.slice(0, 5).join('\n') + (lines.length > 5 ? '...' : '')
    : body;

  return (
    <div>
      <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">{preview}</p>
      {isLong && (
        <Button
          variant="link"
          size="sm"
          className="h-5 px-0 text-xs text-muted-foreground"
          onClick={() => setShowFull(!showFull)}
        >
          {showFull ? 'Ver menos' : 'Ver mais'}
        </Button>
      )}
    </div>
  );
}
