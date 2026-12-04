import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calendar as CalendarComponent } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Deal, Organization } from '@/types/pipeline';
import type { Database } from '@/integrations/supabase/types';
import { useActivityMutations } from '@/hooks/useActivityMutations';
import { useDealMutations, DealStatus, UpdateDealFieldsData } from '@/hooks/useDealMutations';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActivityDialog } from './ActivityDialog';
import { CadenceProgressTracker } from './CadenceProgressTracker';
import { ActivityCopyBlock } from './ActivityCopyBlock';
import { cn } from '@/lib/utils';
import { formatCopilotDate } from '@/lib/copilotDates';
import { TalkTracksSection } from './TalkTracksSection';
import { DealNotesSection } from './DealNotesSection';
import {
  Target,
  Clock,
  AlertTriangle,
  Copy,
  CheckCircle2,
  Mail,
  Phone,
  Linkedin,
  Instagram,
  MessageCircle,
  Calendar,
  Building2,
  DollarSign,
  Sparkles,
  MapPin,
  Users,
  BookOpen,
  MessageSquare,
  ThumbsUp,
  User,
  History,
  Layers,
  ExternalLink,
  Plus,
  Loader2,
  Edit2,
  Trophy,
  XCircle,
  RotateCcw,
  Save,
  X,
  CalendarIcon,
  Trash2,
  GitBranch,
} from 'lucide-react';

interface StageConfig {
  id: string;
  pipedrive_stage_id: string;
  stage_name: string;
  objective: string | null;
  exit_validation: string | null;
  stagnation_days: number | null;
  target_conversion_rate: number | null;
  observations: string | null;
}

interface PipedriveStage {
  pipedrive_id: string;
  name: string;
  stage_order: number | null;
}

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

interface CadenceFlow {
  id: string;
  name: string;
}

interface CadenceProgress {
  id: string;
  deal_id: string;
  cadence_flow_id: string;
  current_step_id: string | null;
  last_step_completed_at: string | null;
  is_active: boolean;
}

interface NextActivity {
  id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  done: boolean;
}

interface TalkTrack {
  id: string;
  objection_text: string;
  response_template: string | null;
  objection_category: string;
  use_count: number;
}

interface Activity {
  id: string;
  type: string | null;
  subject: string | null;
  due_date: string | null;
  done: boolean;
}

type OrganizationDeal = Pick<Database['public']['Tables']['pipedrive_deals']['Row'],
  'id' | 'title' | 'amount' | 'status' | 'expected_close_date' | 'currency' | 'stage_id' | 'pipedrive_id' | 'owner_email' | 'won_date' | 'pipedrive_add_time' | 'pipedrive_stage_change_time'>;
type OrganizationActivity = Pick<Database['public']['Tables']['pipedrive_activities']['Row'],
  'id' | 'type' | 'subject' | 'due_date' | 'done' | 'owner_email'>;
type DealWithOrganizationAddress = Deal & { org_address?: string | null };

interface DealDetailSheetProps {
  deal: DealWithOrganizationAddress | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  pipelineId: string | null;
  currency: string;
  stageName: string;
  onDealUpdated?: (deal: Deal) => void;
  onDealDeleted?: (dealId: string) => void;
}

const CHANNELS = [
  { value: 'email', label: 'Email', icon: Mail },
  { value: 'call', label: 'Ligação', icon: Phone },
  { value: 'instagram', label: 'Instagram', icon: Instagram },
  { value: 'linkedin', label: 'LinkedIn', icon: Linkedin },
  { value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
];

const ACTION_TYPES = [
  { value: 'initial_contact', label: 'Contato Inicial' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'breakup', label: 'Breakup' },
  { value: 'call_script', label: 'Script de Ligação' },
  { value: 'social_touch', label: 'Toque Social' },
];

const CATEGORY_ICONS: Record<string, typeof DollarSign> = {
  price: DollarSign,
  timing: Clock,
  competition: MessageSquare,
  authority: AlertTriangle,
  need: Target,
};

const getChannelIcon = (channel: string) => {
  const ch = CHANNELS.find(c => c.value === channel);
  return ch?.icon || Mail;
};

export function DealDetailSheet({ 
  deal, 
  open, 
  onOpenChange, 
  clientId,
  pipelineId,
  currency,
  stageName,
  onDealUpdated,
  onDealDeleted,
}: DealDetailSheetProps) {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [stageConfig, setStageConfig] = useState<StageConfig | null>(null);
  const [cadenceSteps, setCadenceSteps] = useState<CadenceStep[]>([]);
  const [cadenceFlows, setCadenceFlows] = useState<CadenceFlow[]>([]);
  const [cadenceProgress, setCadenceProgress] = useState<CadenceProgress | null>(null);
  const [nextActivity, setNextActivity] = useState<NextActivity | null>(null);
  const [talkTracks, setTalkTracks] = useState<TalkTrack[]>([]);
  const [activityHistory, setActivityHistory] = useState<Activity[]>([]);
  const [pipelineName, setPipelineName] = useState<string | null>(null);
  const [canvasExists, setCanvasExists] = useState<boolean | null>(null);
  const [resolvedPipelineId, setResolvedPipelineId] = useState<string | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [orgDeals, setOrgDeals] = useState<OrganizationDeal[]>([]);
  const [orgActivities, setOrgActivities] = useState<OrganizationActivity[]>([]);
  // Inline editing states for the 3 info cards
  const [editingField, setEditingField] = useState<'amount' | 'date' | 'owner' | null>(null);
  const [inlineAmount, setInlineAmount] = useState('');
  const [inlineDate, setInlineDate] = useState('');
  const [pipedriveUsers, setPipedriveUsers] = useState<{ id: number; name: string; email: string }[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingOrgDeals, setLoadingOrgDeals] = useState(false);
  const [loadingOrgActivities, setLoadingOrgActivities] = useState(false);
  const [orgActiveTab, setOrgActiveTab] = useState('resumo');
  const orgSectionRef = useRef<HTMLDivElement>(null);
  
  // Activity management state
  const [activityDialogOpen, setActivityDialogOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [togglingActivityId, setTogglingActivityId] = useState<string | null>(null);
  const [cadencePreFill, setCadencePreFill] = useState<{ type: string; subject: string } | null>(null);
  
  // Deal status management state
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [lostReason, setLostReason] = useState('');
  const [wonDialogOpen, setWonDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  // Deal editing state
  const [isEditing, setIsEditing] = useState(false);
  const [availableStages, setAvailableStages] = useState<PipedriveStage[]>([]);
  const [editedValues, setEditedValues] = useState({
    title: '',
    amount: 0,
    expected_close_date: '',
    stage_id: '',
  });
  
  const { markAsDone, createActivity, updateActivity, deleteActivity, isLoading: isMutating } = useActivityMutations(clientId);
  const { updateDealStatus, updateDealFields, deleteDeal, isLoading: isUpdatingStatus } = useDealMutations(clientId);

  useEffect(() => {
    if (open && deal?.stage_id) {
      fetchDealContext();
    } else if (!open) {
      // Reset state when closed
      setStageConfig(null);
      setCadenceSteps([]);
      setCadenceFlows([]);
      setCadenceProgress(null);
      setTalkTracks([]);
      setActivityHistory([]);
      setPipelineName(null);
      setCanvasExists(null);
      setResolvedPipelineId(null);
      setIsEditing(false);
      setOrganization(null);
      setOrgDeals([]);
      setOrgActivities([]);
      setOrgActiveTab('resumo');
      setEditingField(null);
    }
  }, [open, deal?.stage_id, pipelineId]);

  // Reset edited values when deal changes
  useEffect(() => {
    if (deal) {
      setEditedValues({
        title: deal.title || '',
        amount: deal.amount || 0,
        expected_close_date: deal.expected_close_date || '',
        stage_id: deal.stage_id || '',
      });
    }
  }, [deal]);

  const fetchDealContext = async () => {
    if (!deal?.stage_id) return;
    
    setLoading(true);
    setActivityHistory([]);
    setStageConfig(null);
    setCadenceSteps([]);
    setTalkTracks([]);
    setCanvasExists(null);
    setOrganization(null);
    
    try {
      // Step 1: Resolve the correct pipeline_id (from deal or via stage)
      let effectivePipelineId = pipelineId;
      
      // If no pipelineId from deal, try to get it from the stage
      if (!effectivePipelineId && deal.stage_id) {
        const { data: stageData } = await supabase
          .from('pipedrive_stages')
          .select('pipeline_id')
          .eq('pipedrive_id', deal.stage_id)
          .eq('client_id', clientId)
          .maybeSingle();
        
        if (stageData?.pipeline_id) {
          effectivePipelineId = stageData.pipeline_id;
        }
      }
      
      setResolvedPipelineId(effectivePipelineId);
      
      // Step 2: Fetch pipeline name and available stages
      if (effectivePipelineId) {
        const [pipelineResult, stagesResult] = await Promise.all([
          supabase
            .from('pipedrive_pipelines')
            .select('name')
            .eq('pipedrive_id', effectivePipelineId)
            .eq('client_id', clientId)
            .maybeSingle(),
          supabase
            .from('pipedrive_stages')
            .select('pipedrive_id, name, stage_order')
            .eq('client_id', clientId)
            .eq('pipeline_id', effectivePipelineId)
            .order('stage_order', { ascending: true })
        ]);
        
        setPipelineName(pipelineResult.data?.name || null);
        setAvailableStages(stagesResult.data || []);
      }

      // Step 3: Get canvas for this client and specific pipeline
      let canvas: { id: string } | null = null;
      
      if (effectivePipelineId) {
        const { data: canvasData } = await supabase
          .from('sales_model_canvas')
          .select('id')
          .eq('client_id', clientId)
          .eq('pipeline_id', effectivePipelineId)
          .eq('is_active', true)
          .maybeSingle();
        
        canvas = canvasData;
      }
      
      setCanvasExists(!!canvas);

      if (canvas) {
        // Get stage config for this stage
        const { data: config } = await supabase
          .from('canvas_stage_config')
          .select('*')
          .eq('canvas_id', canvas.id)
          .eq('pipedrive_stage_id', deal.stage_id)
          .maybeSingle();

        setStageConfig(config);

        // Get cadence flows and steps for this canvas
        const { data: flows } = await supabase
          .from('canvas_cadence_flows')
          .select('id, name')
          .eq('canvas_id', canvas.id)
          .eq('is_active', true);

        if (flows && flows.length > 0) {
          setCadenceFlows(flows);
          const flowIds = flows.map(f => f.id);
          const { data: steps } = await supabase
            .from('canvas_cadence_steps')
            .select('id, day_number, channel, action_type, subject, copy_template, call_script, notes, cadence_flow_id')
            .in('cadence_flow_id', flowIds)
            .order('day_number', { ascending: true });

          setCadenceSteps(steps || []);
          
          // Fetch cadence progress for this deal
          const { data: progressData } = await supabase
            .from('deal_cadence_progress')
            .select('*')
            .eq('deal_id', deal.id)
            .in('cadence_flow_id', flowIds)
            .maybeSingle();
          
          setCadenceProgress(progressData);
        } else {
          setCadenceFlows([]);
          setCadenceSteps([]);
          setCadenceProgress(null);
        }

        // Get talk tracks for this stage
        if (config) {
          const { data: tracks } = await supabase
            .from('canvas_objections')
            .select('id, objection_text, response_template, objection_category, use_count')
            .eq('canvas_id', canvas.id)
            .or(`stage_config_id.eq.${config.id},stage_config_id.is.null`)
            .order('use_count', { ascending: false })
            .limit(5);

          setTalkTracks(tracks || []);
        } else {
          // Get general talk tracks (no stage filter)
          const { data: tracks } = await supabase
            .from('canvas_objections')
            .select('id, objection_text, response_template, objection_category, use_count')
            .eq('canvas_id', canvas.id)
            .order('use_count', { ascending: false })
            .limit(5);

          setTalkTracks(tracks || []);
        }
      }

      // Get next activity for this deal (pending)
      const { data: activity } = await supabase
        .from('pipedrive_activities')
        .select('*')
        .eq('deal_pipedrive_id', deal.pipedrive_id)
        .eq('done', false)
        .order('due_date', { ascending: true })
        .limit(1)
        .maybeSingle();

      setNextActivity(activity);
      
      // Get activity history (all activities for this deal)
      const { data: historyData } = await supabase
        .from('pipedrive_activities')
        .select('id, type, subject, due_date, done')
        .eq('deal_pipedrive_id', deal.pipedrive_id)
        .order('due_date', { ascending: false })
        .limit(500);

      setActivityHistory(historyData || []);

      // Fetch organization data if deal has org_pipedrive_id
      // First get the deal's org_pipedrive_id from the database
      const { data: dealData } = await supabase
        .from('pipedrive_deals')
        .select('org_pipedrive_id')
        .eq('id', deal.id)
        .maybeSingle();
      
      if (dealData?.org_pipedrive_id) {
        const { data: orgData } = await supabase
          .from('pipedrive_organizations')
          .select('*')
          .eq('client_id', clientId)
          .eq('pipedrive_id', dealData.org_pipedrive_id)
          .maybeSingle();
        
        setOrganization(orgData);
      } else {
        setOrganization(null);
      }
    } catch (error) {
      console.error('Error fetching deal context:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrgDeals = async () => {
    if (!clientId) return;
    const orgPipedriveId = organization?.pipedrive_id;
    const orgName = deal?.organization_name;
    if (!orgPipedriveId && !orgName) return;
    
    setLoadingOrgDeals(true);
    try {
      let query = supabase
        .from('pipedrive_deals')
        .select('id, title, amount, status, expected_close_date, currency, stage_id, pipedrive_id, owner_email, won_date, pipedrive_add_time, pipedrive_stage_change_time')
        .eq('client_id', clientId);
      
      if (orgPipedriveId) {
        query = query.eq('org_pipedrive_id', orgPipedriveId);
      } else {
        query = query.eq('organization_name', orgName!);
      }
      
      const { data } = await query.order('expected_close_date', { ascending: false });
      setOrgDeals(data || []);
    } catch (err) {
      console.error('Error fetching org deals:', err);
    } finally {
      setLoadingOrgDeals(false);
    }
  };

  const fetchOrgActivities = async () => {
    if (!clientId) return;
    const orgPipedriveId = organization?.pipedrive_id;
    const orgName = deal?.organization_name;
    if (!orgPipedriveId && !orgName) return;
    
    setLoadingOrgActivities(true);
    try {
      let dealsQuery = supabase
        .from('pipedrive_deals')
        .select('pipedrive_id')
        .eq('client_id', clientId);
      
      if (orgPipedriveId) {
        dealsQuery = dealsQuery.eq('org_pipedrive_id', orgPipedriveId);
      } else {
        dealsQuery = dealsQuery.eq('organization_name', orgName!);
      }
      
      const { data: orgDealsData } = await dealsQuery;

      if (!orgDealsData || orgDealsData.length === 0) {
        setOrgActivities([]);
        return;
      }

      const dealPipedriveIds = orgDealsData.map(d => d.pipedrive_id);
      const { data } = await supabase
        .from('pipedrive_activities')
        .select('id, type, subject, due_date, done, owner_email')
        .eq('client_id', clientId)
        .in('deal_pipedrive_id', dealPipedriveIds)
        .order('due_date', { ascending: false })
        .limit(200);

      setOrgActivities(data || []);
    } catch (err) {
      console.error('Error fetching org activities:', err);
    } finally {
      setLoadingOrgActivities(false);
    }
  };

  const hasOrgData = !!(organization || deal?.organization_name);

  useEffect(() => {
    if (orgActiveTab === 'deals' && hasOrgData && orgDeals.length === 0 && !loadingOrgDeals) {
      fetchOrgDeals();
    } else if (orgActiveTab === 'atividades' && hasOrgData && orgActivities.length === 0 && !loadingOrgActivities) {
      fetchOrgActivities();
    }
  }, [orgActiveTab, organization, deal?.organization_name]);

  const handleOpenSalesCanvas = () => {
    if (resolvedPipelineId) {
      navigate(`/sales-canvas?pipelineId=${resolvedPipelineId}`);
      onOpenChange(false);
    }
  };
  
  const handleCreateCanvas = async () => {
    if (!resolvedPipelineId || !clientId) return;
    
    try {
      const { error } = await supabase
        .from('sales_model_canvas')
        .insert({
          client_id: clientId,
          pipeline_id: resolvedPipelineId,
          pipeline_name: pipelineName,
        });

      if (error) throw error;
      
      toast.success('Canvas criado! Redirecionando...');
      navigate(`/sales-canvas?pipelineId=${resolvedPipelineId}`);
      onOpenChange(false);
    } catch (error) {
      console.error('Error creating canvas:', error);
      toast.error('Erro ao criar canvas');
    }
  };

  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado!`);
  };

  const handleIncrementTalkTrackUse = async (trackId: string) => {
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

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: currency,
    }).format(value);
  };

  // Activity handlers
  const handleToggleActivityDone = async (activity: Activity) => {
    setTogglingActivityId(activity.id);
    const newDoneStatus = !activity.done;
    const success = await markAsDone(activity.id, newDoneStatus);
    
    if (success) {
      // Update local state
      setActivityHistory(prev => 
        prev.map(a => a.id === activity.id ? { ...a, done: newDoneStatus } : a)
      );
      
      // If this was the next activity and is now done, update next activity
      if (nextActivity?.id === activity.id && newDoneStatus) {
        setNextActivity(null);
        // Find the new next pending activity
        const newNext = activityHistory.find(a => a.id !== activity.id && !a.done);
        if (newNext) {
          setNextActivity(newNext);
        }
      } else if (nextActivity?.id === activity.id && !newDoneStatus) {
        setNextActivity({ ...nextActivity, done: false });
      }
    }
    setTogglingActivityId(null);
  };

  const handleCreateActivity = () => {
    setEditingActivity(null);
    setActivityDialogOpen(true);
  };

  const handleEditActivity = (activity: Activity) => {
    setEditingActivity(activity);
    setActivityDialogOpen(true);
  };

  const handleSaveActivity = async (data: {
    subject: string;
    type: string;
    due_date?: string;
    done?: boolean;
    note?: string;
  }) => {
    if (editingActivity) {
      const success = await updateActivity(editingActivity.id, data);
      if (success) {
        setActivityHistory(prev => 
          prev.map(a => a.id === editingActivity.id 
            ? { ...a, subject: data.subject, type: data.type, due_date: data.due_date || null, done: data.done || false } 
            : a
          )
        );
        if (nextActivity?.id === editingActivity.id) {
          setNextActivity(prev => prev ? { ...prev, subject: data.subject, type: data.type, due_date: data.due_date || null, done: data.done || false } : null);
        }
      }
      return success;
    } else {
      const newActivity = await createActivity(deal!.pipedrive_id, data);
      if (newActivity) {
        const activityItem: Activity = {
          id: newActivity.id,
          type: data.type,
          subject: data.subject,
          due_date: data.due_date || null,
          done: data.done || false,
        };
        setActivityHistory(prev => [activityItem, ...prev]);
        
        // If this is now the earliest pending activity, set as next
        if (!data.done && (!nextActivity || (data.due_date && nextActivity.due_date && data.due_date < nextActivity.due_date))) {
          setNextActivity(activityItem);
        }
        return true;
      }
      return false;
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    const success = await deleteActivity(activityId);
    if (success) {
      setActivityHistory(prev => prev.filter(a => a.id !== activityId));
      if (nextActivity?.id === activityId) {
        const newNext = activityHistory.find(a => a.id !== activityId && !a.done);
        setNextActivity(newNext || null);
      }
      setActivityDialogOpen(false);
      setEditingActivity(null);
    }
  };

  // Inline field editing handlers
  const handleStartInlineEdit = (field: 'amount' | 'date' | 'owner') => {
    if (deal?.status !== 'open') return;
    if (field === 'amount') {
      setInlineAmount(deal?.amount ? String(deal.amount) : '');
      setEditingField('amount');
    } else if (field === 'date') {
      setInlineDate(deal?.expected_close_date || '');
      setEditingField('date');
    } else if (field === 'owner') {
      setEditingField('owner');
      if (pipedriveUsers.length === 0) fetchPipedriveUsers();
    }
  };

  const fetchPipedriveUsers = async () => {
    setLoadingUsers(true);
    try {
      const { data, error } = await supabase.functions.invoke('pipedrive-deal', {
        body: { action: 'list_users', client_id: clientId },
      });
      if (!error && data?.users) {
        setPipedriveUsers(data.users);
      }
    } catch (err) {
      console.error('Error fetching users:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleSaveInlineAmount = async () => {
    if (!deal) return;
    const parsed = parseFloat(inlineAmount);
    if (isNaN(parsed) || parsed < 0) return;
    const result = await updateDealFields(deal.id, { amount: parsed });
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
    }
    setEditingField(null);
  };

  const handleSaveInlineDate = async (date: Date | undefined) => {
    if (!deal || !date) return;
    const formatted = format(date, 'yyyy-MM-dd');
    const result = await updateDealFields(deal.id, { expected_close_date: formatted });
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
    }
    setEditingField(null);
  };

  const handleSaveInlineOwner = async (userId: number) => {
    if (!deal) return;
    const result = await updateDealFields(deal.id, { owner_id: userId });
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
    }
    setEditingField(null);
  };

  // Deal status handlers
  const handleOpenWonDialog = () => {
    setWonDialogOpen(true);
  };

  const handleMarkAsWon = async () => {
    if (!deal) return;
    const result = await updateDealStatus(deal.id, 'won', undefined, deal.amount ?? undefined);
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
      setWonDialogOpen(false);
      onOpenChange(false);
    }
  };

  const handleWonEditAndClose = () => {
    setWonDialogOpen(false);
    handleStartEditing();
  };

  const handleMarkAsLost = async () => {
    if (!deal || !lostReason.trim()) return;
    const result = await updateDealStatus(deal.id, 'lost', lostReason);
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
      setLostDialogOpen(false);
      setLostReason('');
      onOpenChange(false);
    }
  };

  const handleReopen = async () => {
    if (!deal) return;
    const result = await updateDealStatus(deal.id, 'open');
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
      onOpenChange(false);
    }
  };

  const handleDelete = async () => {
    if (!deal) return;
    const result = await deleteDeal(deal.id);
    if (result.success) {
      onDealDeleted?.(deal.id);
      setDeleteDialogOpen(false);
      onOpenChange(false);
    }
  };

  // Edit handlers
  const handleStartEditing = () => {
    if (deal) {
      setEditedValues({
        title: deal.title || '',
        amount: deal.amount || 0,
        expected_close_date: deal.expected_close_date || '',
        stage_id: deal.stage_id || '',
      });
      setIsEditing(true);
    }
  };

  const handleCancelEditing = () => {
    if (deal) {
      setEditedValues({
        title: deal.title || '',
        amount: deal.amount || 0,
        expected_close_date: deal.expected_close_date || '',
        stage_id: deal.stage_id || '',
      });
    }
    setIsEditing(false);
  };

  const handleSaveFields = async () => {
    if (!deal) return;

    // Build the fields that have changed
    const fieldsToUpdate: UpdateDealFieldsData = {};
    
    if (editedValues.title !== (deal.title || '')) {
      fieldsToUpdate.title = editedValues.title;
    }
    if (editedValues.amount !== (deal.amount || 0)) {
      fieldsToUpdate.amount = editedValues.amount;
    }
    if (editedValues.expected_close_date !== (deal.expected_close_date || '')) {
      fieldsToUpdate.expected_close_date = editedValues.expected_close_date || undefined;
    }
    if (editedValues.stage_id !== (deal.stage_id || '')) {
      fieldsToUpdate.stage_id = editedValues.stage_id;
    }

    // If no changes, just close edit mode
    if (Object.keys(fieldsToUpdate).length === 0) {
      setIsEditing(false);
      return;
    }

    const result = await updateDealFields(deal.id, fieldsToUpdate);
    if (result.success && result.deal) {
      onDealUpdated?.(result.deal);
      setIsEditing(false);
    }
  };

  const isOverdue = deal?.expected_close_date && new Date(deal.expected_close_date) < new Date();

  // Cadence-activity alignment logic
  const isChannelCompatible = (activityType: string | null, cadenceChannel: string): boolean => {
    const map: Record<string, string[]> = {
      email: ['email'],
      call: ['call', 'talk'],
      whatsapp: ['whatsapp'],
      instagram: ['instagram'],
      linkedin: ['linkedin'],
      meeting: ['meeting'],
    };
    const compatibleTypes = map[cadenceChannel] || [];
    return compatibleTypes.includes((activityType || '').toLowerCase());
  };

  const currentCadenceStep = cadenceProgress?.is_active && cadenceProgress?.current_step_id
    ? cadenceSteps.find(s => s.id === cadenceProgress.current_step_id) || null
    : null;

  const getChannelLabel = (channel: string) => {
    const ch = CHANNELS.find(c => c.value === channel);
    return ch?.label || channel;
  };

  const cadenceHasDivergence = !!(
    nextActivity && currentCadenceStep && 
    !isChannelCompatible(nextActivity.type, currentCadenceStep.channel)
  );

  const handleCreateFromCadence = () => {
    if (!currentCadenceStep) return;
    // Map cadence channel to Pipedrive activity type
    const channelToType: Record<string, string> = {
      email: 'email',
      call: 'call',
      whatsapp: 'whatsapp',
      instagram: 'instagram',
      linkedin: 'linkedin',
      meeting: 'meeting',
    };
    setEditingActivity(null);
    setActivityDialogOpen(true);
    // We'll use a ref-like pattern: set a pre-fill state
    setCadencePreFill({
      type: channelToType[currentCadenceStep.channel] || 'task',
      subject: currentCadenceStep.subject || `${getChannelLabel(currentCadenceStep.channel)} - Cadência`,
    });
  };

  if (!deal) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[95vw] lg:w-[70vw] max-w-[95vw] lg:max-w-[70vw] h-[90vh] max-h-[90vh] p-0 overflow-hidden flex flex-col gap-0">
          {/* Sticky Header */}
          <div className="sticky top-0 z-10 bg-background border-b px-8 py-5">
            <DialogHeader className="text-left">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <DialogTitle className="text-xl truncate">{deal.title || 'Sem título'}</DialogTitle>
                    {!isEditing && deal.status === 'open' && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        onClick={handleStartEditing}
                      >
                        <Edit2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <DialogDescription className="flex flex-col gap-1 mt-1">
                    {deal.organization_name ? (
                      <span 
                        className="flex items-center gap-2 cursor-pointer hover:text-foreground transition-colors group"
                        onClick={() => {
                          orgSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                      >
                        <Building2 className="h-4 w-4" />
                        <span className="group-hover:underline text-primary font-medium">{deal.organization_name}</span>
                      </span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Building2 className="h-4 w-4" />
                        Sem organização
                      </span>
                    )}
                    {pipelineName && (
                      <span className="flex items-center gap-2 text-xs">
                        <Layers className="h-3 w-3" />
                        Pipeline: {pipelineName}
                      </span>
                    )}
                  </DialogDescription>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant={isOverdue ? 'destructive' : 'default'}>
                    {isEditing ? 'Editando' : stageName}
                  </Badge>
                  {!isEditing && deal.status === 'open' && (
                    <>
                       <Button 
                        variant="outline" 
                        size="sm"
                        className="h-7 px-2.5 text-xs border-success text-success hover:bg-success/10"
                        onClick={handleOpenWonDialog}
                        disabled={isUpdatingStatus}
                      >
                        {isUpdatingStatus ? (
                          <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        ) : (
                          <Trophy className="h-3 w-3 mr-1" />
                        )}
                        Won
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        className="h-7 px-2.5 text-xs border-destructive text-destructive hover:bg-destructive/10"
                        onClick={() => setLostDialogOpen(true)}
                        disabled={isUpdatingStatus}
                      >
                        <XCircle className="h-3 w-3 mr-1" />
                        Lost
                      </Button>
                    </>
                  )}
                  {!isEditing && deal.status !== 'open' && (
                    <>
                      <Badge className={cn(
                        "text-sm px-3 py-1 font-semibold",
                        deal.status === 'won'
                          ? "bg-success text-success-foreground border-success"
                          : "bg-destructive text-destructive-foreground border-destructive"
                      )}>
                        {deal.status === 'won' ? (
                          <Trophy className="h-3.5 w-3.5 mr-1.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 mr-1.5" />
                        )}
                        {deal.status === 'won' ? 'Won' : 'Lost'}
                      </Badge>
                      <Button 
                        variant="outline" 
                        size="sm"
                        className="h-7 px-2.5 text-xs"
                        onClick={handleReopen}
                        disabled={isUpdatingStatus}
                      >
                        {isUpdatingStatus ? (
                          <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3 w-3 mr-1" />
                        )}
                        Reopen
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </DialogHeader>
          </div>

          {/* Scrollable Body */}
          <ScrollArea className="flex-1">
            <div className="p-8 space-y-6">

            {/* Loading Spinner */}
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20">
                <Loader2 className="h-12 w-12 animate-spin text-primary" />
                <p className="mt-4 text-sm text-muted-foreground">
                  Carregando informações do deal...
                </p>
              </div>
            ) : (
              <>


                {/* Edit Form */}
                {isEditing ? (
                  <Card className="border-primary/30 bg-primary/5">
                    <CardHeader className="pb-3">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <Edit2 className="h-4 w-4 text-primary" />
                        Editar Deal
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* Title */}
                      <div className="space-y-2">
                        <Label htmlFor="edit-title">Título</Label>
                        <Input
                          id="edit-title"
                          value={editedValues.title}
                          onChange={(e) => setEditedValues(prev => ({ ...prev, title: e.target.value }))}
                          placeholder="Título do deal"
                        />
                      </div>

                      {/* Amount */}
                      <div className="space-y-2">
                        <Label htmlFor="edit-amount">Valor ({currency})</Label>
                        <Input
                          id="edit-amount"
                          type="number"
                          min={0}
                          step={0.01}
                          value={editedValues.amount}
                          onChange={(e) => setEditedValues(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                          placeholder="Valor do deal"
                        />
                      </div>

                      {/* Expected Close Date */}
                      <div className="space-y-2">
                        <Label>Data Prevista de Fechamento</Label>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(
                                "w-full justify-start text-left font-normal",
                                !editedValues.expected_close_date && "text-muted-foreground"
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4" />
                              {editedValues.expected_close_date
                                ? format(new Date(editedValues.expected_close_date + 'T12:00:00'), "dd 'de' MMMM 'de' yyyy", { locale: ptBR })
                                : "Selecionar data"
                              }
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <CalendarComponent
                              mode="single"
                              selected={editedValues.expected_close_date ? new Date(editedValues.expected_close_date + 'T12:00:00') : undefined}
                              onSelect={(date) => setEditedValues(prev => ({
                                ...prev,
                                expected_close_date: date ? format(date, 'yyyy-MM-dd') : ''
                              }))}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                      </div>

                      {/* Stage */}
                      {availableStages.length > 0 && (
                        <div className="space-y-2">
                          <Label>Etapa do Pipeline</Label>
                          <Select
                            value={editedValues.stage_id}
                            onValueChange={(value) => setEditedValues(prev => ({ ...prev, stage_id: value }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecionar etapa" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableStages.map((stage) => (
                                <SelectItem key={stage.pipedrive_id} value={stage.pipedrive_id}>
                                  {stage.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}

                      {/* Action Buttons */}
                      <div className="flex gap-2 pt-2">
                        <Button
                          variant="outline"
                          className="flex-1"
                          onClick={handleCancelEditing}
                          disabled={isUpdatingStatus}
                        >
                          <X className="h-4 w-4 mr-2" />
                          Cancelar
                        </Button>
                        <Button
                          className="flex-1"
                          onClick={handleSaveFields}
                          disabled={isUpdatingStatus || !editedValues.title.trim()}
                        >
                          {isUpdatingStatus ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4 mr-2" />
                          )}
                          Salvar
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  /* Deal Info - View Mode with Inline Editing */
                  <div className="grid grid-cols-3 gap-4">
                    {/* Amount Card */}
                    <Card 
                      className={cn(
                        "bg-primary/5 border-primary/20 transition-all",
                        deal.status === 'open' && "cursor-pointer hover:border-primary/50 hover:shadow-md"
                      )}
                      onClick={() => handleStartInlineEdit('amount')}
                    >
                      <CardContent className="p-3 text-center relative">
                        {editingField === 'amount' ? (
                          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                            <DollarSign className="h-4 w-4 mx-auto text-primary mb-1" />
                            <Input
                              type="number"
                              min={0}
                              step={0.01}
                              value={inlineAmount}
                              onChange={(e) => setInlineAmount(e.target.value)}
                              className="text-center h-8 text-sm"
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveInlineAmount();
                                if (e.key === 'Escape') setEditingField(null);
                              }}
                            />
                            <div className="flex gap-1 justify-center">
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setEditingField(null)}>
                                <X className="h-3 w-3" />
                              </Button>
                              <Button size="sm" className="h-6 px-2 text-xs" onClick={handleSaveInlineAmount} disabled={isUpdatingStatus}>
                                {isUpdatingStatus ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <DollarSign className="h-4 w-4 mx-auto text-primary mb-1" />
                            <p className="text-lg font-bold text-primary">
                              {formatCurrency(deal.amount || 0)}
                            </p>
                            <p className="text-xs text-muted-foreground">Valor</p>
                            {deal.status === 'open' && (
                              <Edit2 className="h-3 w-3 absolute top-2 right-2 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                            )}
                          </>
                        )}
                      </CardContent>
                    </Card>

                    {/* Date Card */}
                    <Popover open={editingField === 'date'} onOpenChange={(open) => !open && setEditingField(null)}>
                      <PopoverTrigger asChild>
                        <Card 
                          className={cn(
                            "bg-muted/50 transition-all",
                            deal.status === 'open' && "cursor-pointer hover:border-primary/50 hover:shadow-md"
                          )}
                          onClick={() => handleStartInlineEdit('date')}
                        >
                          <CardContent className="p-3 text-center">
                            <Calendar className="h-4 w-4 mx-auto text-muted-foreground mb-1" />
                            <p className={`text-sm font-medium ${isOverdue ? 'text-destructive' : ''}`}>
                              {deal.expected_close_date 
                                ? format(new Date(deal.expected_close_date + 'T12:00:00'), "dd 'de' MMM", { locale: ptBR })
                                : '-'
                              }
                            </p>
                            <p className="text-xs text-muted-foreground">Previsão</p>
                          </CardContent>
                        </Card>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="center">
                        <CalendarComponent
                          mode="single"
                          selected={deal.expected_close_date ? new Date(deal.expected_close_date + 'T12:00:00') : undefined}
                          onSelect={(date) => handleSaveInlineDate(date)}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>

                    {/* Owner Card */}
                    <Popover open={editingField === 'owner'} onOpenChange={(open) => !open && setEditingField(null)}>
                      <PopoverTrigger asChild>
                        <Card 
                          className={cn(
                            "bg-muted/50 transition-all",
                            deal.status === 'open' && "cursor-pointer hover:border-primary/50 hover:shadow-md"
                          )}
                          onClick={() => handleStartInlineEdit('owner')}
                        >
                          <CardContent className="p-3 text-center">
                            <User className="h-4 w-4 mx-auto text-muted-foreground mb-1" />
                            <p className="text-sm font-medium">
                              {deal.owner_email?.split('@')[0] || '-'}
                            </p>
                            <p className="text-xs text-muted-foreground">Responsável</p>
                          </CardContent>
                        </Card>
                      </PopoverTrigger>
                      <PopoverContent className="w-56 p-2" align="center">
                        <p className="text-xs font-medium text-muted-foreground mb-2 px-1">Selecionar responsável</p>
                        {loadingUsers ? (
                          <div className="flex items-center justify-center py-4">
                            <Loader2 className="h-4 w-4 animate-spin" />
                          </div>
                        ) : (
                          <div className="space-y-1 max-h-48 overflow-y-auto">
                            {pipedriveUsers.map((user) => (
                              <Button
                                key={user.id}
                                variant="ghost"
                                size="sm"
                                className="w-full justify-start text-sm h-8"
                                onClick={() => handleSaveInlineOwner(user.id)}
                                disabled={isUpdatingStatus}
                              >
                                <User className="h-3 w-3 mr-2 shrink-0" />
                                <span className="truncate">{user.name}</span>
                              </Button>
                            ))}
                            {pipedriveUsers.length === 0 && !loadingUsers && (
                              <p className="text-xs text-muted-foreground text-center py-2">Nenhum usuário encontrado</p>
                            )}
                          </div>
                        )}
                      </PopoverContent>
                    </Popover>
                  </div>
                )}

                {/* Contact Information */}
                {(deal.person_name || deal.person_email || deal.person_phone) && (
                  <Card className="border-accent/30 bg-accent/5">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <User className="h-4 w-4 text-accent" />
                        Informações de Contato
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {deal.person_name && (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <User className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm font-medium">{deal.person_name}</span>
                          </div>
                        </div>
                      )}
                      
                      {deal.person_email && (
                        <div className="flex items-center justify-between group">
                          <a 
                            href={`mailto:${deal.person_email}`}
                            className="flex items-center gap-2 text-sm text-primary hover:underline"
                          >
                            <Mail className="h-4 w-4" />
                            {deal.person_email}
                          </a>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleCopyText(deal.person_email!, 'Email')}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                      
                      {deal.person_phone && (
                        <div className="flex items-center justify-between group">
                          <a 
                            href={`tel:${deal.person_phone}`}
                            className="flex items-center gap-2 text-sm text-primary hover:underline"
                          >
                            <Phone className="h-4 w-4" />
                            {deal.person_phone}
                          </a>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleCopyText(deal.person_phone!, 'Telefone')}
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Organization Information - Expanded */}
                {(organization || deal?.organization_name) && (
                  <div ref={orgSectionRef}>
                    <Card className="border-primary/30 bg-primary/5 dark:bg-primary/10">
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                            <Building2 className="h-5 w-5 text-primary" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <CardTitle className="text-base font-semibold truncate">{organization?.name || deal?.organization_name}</CardTitle>
                            {organization?.owner_email && (
                              <p className="text-xs text-muted-foreground">Owner: {organization.owner_email}</p>
                            )}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <Tabs value={orgActiveTab} onValueChange={setOrgActiveTab}>
                          <TabsList className="w-full">
                            <TabsTrigger value="resumo" className="flex-1 text-xs">Resumo</TabsTrigger>
                            <TabsTrigger value="deals" className="flex-1 text-xs">Deals</TabsTrigger>
                            <TabsTrigger value="atividades" className="flex-1 text-xs">Atividades</TabsTrigger>
                          </TabsList>

                          {/* Resumo Tab */}
                          <TabsContent value="resumo" className="space-y-4 mt-3">
                            {organization ? (
                              <>
                                {/* Address */}
                                {(organization.address || organization.address_locality || organization.address_country) && (
                                  <div className="flex items-start gap-2 text-sm text-muted-foreground">
                                    <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                                    <span>
                                      {organization.address}
                                      {organization.address_locality && ` - ${organization.address_locality}`}
                                      {organization.address_country && ` / ${organization.address_country}`}
                                      {organization.address_postal_code && ` (${organization.address_postal_code})`}
                                    </span>
                                  </div>
                                )}

                                {/* CC Email */}
                                {organization.cc_email && (
                                  <div className="flex items-center justify-between group">
                                    <a href={`mailto:${organization.cc_email}`} className="flex items-center gap-2 text-sm text-primary hover:underline">
                                      <Mail className="h-4 w-4" />
                                      {organization.cc_email}
                                    </a>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleCopyText(organization.cc_email!, 'Email CC')}>
                                      <Copy className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}

                                {/* Metrics */}
                                <div className="grid grid-cols-3 gap-2">
                                  <div className="text-center p-2 bg-background rounded-lg">
                                    <div className="flex items-center justify-center gap-1">
                                      <Users className="h-3 w-3 text-muted-foreground" />
                                      <p className="text-lg font-bold">{organization.people_count || 0}</p>
                                    </div>
                                    <p className="text-xs text-muted-foreground">Pessoas</p>
                                  </div>
                                  <div className="text-center p-2 bg-background rounded-lg">
                                    <p className="text-lg font-bold text-primary">{organization.open_deals_count || 0}</p>
                                    <p className="text-xs text-muted-foreground">Abertos</p>
                                  </div>
                                  <div className="text-center p-2 bg-background rounded-lg">
                                    <p className="text-lg font-bold text-success">{organization.won_deals_count || 0}</p>
                                    <p className="text-xs text-muted-foreground">Ganhos</p>
                                  </div>
                                </div>

                                {(organization.lost_deals_count ?? 0) > 0 && (
                                  <div className="flex items-center gap-2 p-2 rounded-lg bg-destructive/10 text-destructive text-sm">
                                    <XCircle className="h-4 w-4" />
                                    <span>{organization.lost_deals_count} deal(s) perdido(s)</span>
                                  </div>
                                )}

                                {/* Activity Dates */}
                                <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                                  {organization.last_activity_date && (
                                    <div className="flex items-center gap-1">
                                      <History className="h-3 w-3" />
                                      <span>Última: {format(new Date(organization.last_activity_date + 'T12:00:00'), "dd/MM/yy", { locale: ptBR })}</span>
                                    </div>
                                  )}
                                  {organization.next_activity_date && (
                                    <div className="flex items-center gap-1">
                                      <Calendar className="h-3 w-3" />
                                      <span>Próxima: {format(new Date(organization.next_activity_date + 'T12:00:00'), "dd/MM/yy", { locale: ptBR })}</span>
                                    </div>
                                  )}
                                </div>

                                {/* Created / Updated */}
                                {(organization.add_time || organization.update_time) && (
                                  <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground border-t pt-2">
                                    {organization.add_time && (
                                      <div className="flex items-center gap-1">
                                        <Clock className="h-3 w-3" />
                                        <span>Criado: {format(new Date(organization.add_time), "dd/MM/yy", { locale: ptBR })}</span>
                                      </div>
                                    )}
                                    {organization.update_time && (
                                      <div className="flex items-center gap-1">
                                        <Clock className="h-3 w-3" />
                                        <span>Atualizado: {format(new Date(organization.update_time), "dd/MM/yy", { locale: ptBR })}</span>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </>
                            ) : (
                              <>
                                {/* Fallback: deal-level org data */}
                                {deal?.org_address && (
                                  <div className="flex items-start gap-2 text-sm text-muted-foreground">
                                    <MapPin className="h-4 w-4 mt-0.5 shrink-0" />
                                    <span>{deal.org_address}</span>
                                  </div>
                                )}
                                {deal?.person_email && (
                                  <div className="flex items-center justify-between group">
                                    <a href={`mailto:${deal.person_email}`} className="flex items-center gap-2 text-sm text-primary hover:underline">
                                      <Mail className="h-4 w-4" />
                                      {deal.person_email}
                                    </a>
                                    <Button variant="ghost" size="icon" className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleCopyText(deal.person_email!, 'Email')}>
                                      <Copy className="h-3 w-3" />
                                    </Button>
                                  </div>
                                )}
                                {deal?.person_phone && (
                                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Phone className="h-4 w-4" />
                                    <span>{deal.person_phone}</span>
                                  </div>
                                )}
                                {deal?.person_name && (
                                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <User className="h-4 w-4" />
                                    <span>{deal.person_name}</span>
                                  </div>
                                )}
                                <p className="text-xs text-muted-foreground italic">Dados completos da organização não disponíveis. Veja as abas Deals e Atividades para o histórico.</p>
                              </>
                            )}
                          </TabsContent>

                          {/* Deals Tab */}
                          <TabsContent value="deals" className="mt-3">
                            {loadingOrgDeals ? (
                              <div className="space-y-2">
                                {[1, 2, 3].map(i => <Skeleton key={i} className="h-14 w-full" />)}
                              </div>
                            ) : orgDeals.length === 0 ? (
                              <p className="text-sm text-muted-foreground italic text-center py-6">Nenhum deal encontrado.</p>
                            ) : (
                              <div className="space-y-2 max-h-[350px] overflow-y-auto">
                                {orgDeals.map(d => (
                                  <div key={d.id} className="flex items-center justify-between p-2.5 rounded-lg border bg-background hover:bg-muted/30 transition-colors">
                                    <div className="flex-1 min-w-0">
                                      <p className="text-sm font-medium truncate">{d.title || 'Sem título'}</p>
                                      <div className="flex items-center gap-2 mt-0.5">
                                        <Badge
                                          variant={d.status === 'won' ? 'default' : d.status === 'lost' ? 'destructive' : 'secondary'}
                                          className={cn("text-xs", d.status === 'won' && "bg-success/15 text-success border-success/30")}
                                        >
                                          {d.status === 'won' ? 'Ganho' : d.status === 'lost' ? 'Perdido' : 'Aberto'}
                                        </Badge>
                                        {d.owner_email && (
                                          <span className="text-xs text-muted-foreground">{d.owner_email.split('@')[0]}</span>
                                        )}
                                        {d.expected_close_date && (
                                          <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                                            <Clock className="h-3 w-3" />
                                            {format(new Date(d.expected_close_date + 'T12:00:00'), "dd/MM/yy", { locale: ptBR })}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    {d.amount != null && d.amount > 0 && (
                                      <span className="text-sm font-bold text-primary whitespace-nowrap ml-2 flex items-center gap-0.5">
                                        <DollarSign className="h-3 w-3" />
                                        {new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0 }).format(d.amount)}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </TabsContent>

                          {/* Atividades Tab */}
                          <TabsContent value="atividades" className="mt-3">
                            {loadingOrgActivities ? (
                              <div className="space-y-2">
                                {[1, 2, 3].map(i => <Skeleton key={i} className="h-12 w-full" />)}
                              </div>
                            ) : orgActivities.length === 0 ? (
                              <p className="text-sm text-muted-foreground italic text-center py-6">Nenhuma atividade encontrada.</p>
                            ) : (
                              <div className="space-y-2 max-h-[350px] overflow-y-auto">
                                {orgActivities.map(act => {
                                  const ActIcon = getChannelIcon(act.type || 'email');
                                  return (
                                    <div key={act.id} className="flex items-center gap-2.5 p-2.5 rounded-lg border bg-background hover:bg-muted/30 transition-colors">
                                      <div className={`h-7 w-7 rounded-full flex items-center justify-center shrink-0 ${act.done ? 'bg-success/10' : 'bg-muted'}`}>
                                        {act.done ? (
                                          <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                                        ) : (
                                          <ActIcon className="h-3.5 w-3.5 text-muted-foreground" />
                                        )}
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <p className={`text-sm font-medium truncate ${act.done ? 'text-muted-foreground line-through' : ''}`}>
                                          {act.subject || 'Sem assunto'}
                                        </p>
                                        <div className="flex items-center gap-2 mt-0.5">
                                          {act.type && <Badge variant="outline" className="text-xs py-0">{act.type}</Badge>}
                                          {act.due_date && (
                                            <span className="text-xs text-muted-foreground shrink-0">
                                              {formatCopilotDate(act.due_date)}
                                            </span>
                                          )}
                                          {act.owner_email && (
                                            <span className="text-xs text-muted-foreground">{act.owner_email.split('@')[0]}</span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </TabsContent>
                        </Tabs>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Next Activity */}
                {nextActivity && (() => {
                  const actType = (nextActivity.type || 'task').toLowerCase();
                  const typeConfig: Record<string, { icon: typeof Mail; label: string; color: string; bg: string }> = {
                    talk: { icon: Phone, label: 'Talk', color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' },
                    call: { icon: Phone, label: 'Ligação', color: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/30' },
                    instagram: { icon: Instagram, label: 'Instagram', color: 'text-pink-400', bg: 'bg-pink-500/15 border-pink-500/30' },
                    email: { icon: Mail, label: 'Email', color: 'text-sky-400', bg: 'bg-sky-500/15 border-sky-500/30' },
                    meeting: { icon: Calendar, label: 'Meeting', color: 'text-violet-400', bg: 'bg-violet-500/15 border-violet-500/30' },
                    whatsapp: { icon: MessageCircle, label: 'WhatsApp', color: 'text-green-400', bg: 'bg-green-500/15 border-green-500/30' },
                    linkedin: { icon: Linkedin, label: 'LinkedIn', color: 'text-blue-400', bg: 'bg-blue-500/15 border-blue-500/30' },
                    task: { icon: CheckCircle2, label: 'Task', color: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/30' },
                  };
                  const cfg = typeConfig[actType] || typeConfig.task;
                  const TypeIcon = cfg.icon;
                  const isOverdue = nextActivity.due_date && new Date(nextActivity.due_date + 'T23:59:59') < new Date();

                  return (
                    <Card className="border-warning/50 bg-warning/5">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-warning" />
                            Próxima Atividade
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => handleEditActivity(nextActivity)}
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-start gap-3">
                          <div className="pt-0.5">
                            {togglingActivityId === nextActivity.id ? (
                              <Loader2 className="h-5 w-5 animate-spin text-primary" />
                            ) : (
                              <Checkbox
                                checked={nextActivity.done}
                                onCheckedChange={() => handleToggleActivityDone(nextActivity)}
                                className="h-5 w-5"
                              />
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-2">
                            <p className="font-medium">{nextActivity.subject || nextActivity.type}</p>
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge className={cn("text-xs px-2.5 py-1 gap-1.5 border font-medium", cfg.bg, cfg.color)}>
                                <TypeIcon className="h-3.5 w-3.5" />
                                {cfg.label}
                              </Badge>
                              {nextActivity.due_date && (
                                <Badge variant="outline" className={cn("text-xs px-2.5 py-1 gap-1.5", isOverdue && "border-destructive/50 text-destructive bg-destructive/10")}>
                                  <CalendarIcon className="h-3 w-3" />
                                  {formatCopilotDate(nextActivity.due_date)}
                                  {isOverdue && <span className="font-semibold">• Atrasada</span>}
                                </Badge>
                              )}
                            </div>
                            {/* Cadence divergence banner - Scenario 2 */}
                            {cadenceHasDivergence && currentCadenceStep && (() => {
                              const CadIcon = getChannelIcon(currentCadenceStep.channel);
                              const totalSteps = cadenceSteps.filter(s => s.cadence_flow_id === currentCadenceStep.cadence_flow_id).length;
                              const stepIndex = cadenceSteps
                                .filter(s => s.cadence_flow_id === currentCadenceStep.cadence_flow_id)
                                .findIndex(s => s.id === currentCadenceStep.id) + 1;
                              return (
                                <div className="flex items-start gap-2.5 p-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10">
                                  <Sparkles className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium text-blue-300">
                                      Cadência recomenda: {currentCadenceStep.subject || getChannelLabel(currentCadenceStep.channel)}
                                    </p>
                                    <div className="flex items-center gap-2 mt-0.5">
                                      <CadIcon className="h-3 w-3 text-blue-400/70" />
                                      <span className="text-xs text-blue-400/70">
                                        Step {stepIndex} de {totalSteps} • Dia {currentCadenceStep.day_number} • {getChannelLabel(currentCadenceStep.channel)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                            {nextActivity.due_date && (
                              <p className="text-xs text-muted-foreground">
                                {formatCopilotDate(nextActivity.due_date)}
                              </p>
                            )}
                            {/* Recommended Copy Block */}
                            <ActivityCopyBlock
                              dealId={deal.id}
                              activityId={nextActivity.id}
                              activityType={nextActivity.type || 'task'}
                              activitySubject={nextActivity.subject}
                              cadenceProgress={cadenceProgress}
                              cadenceSteps={cadenceSteps}
                              clientId={clientId}
                              stageConfigId={stageConfig?.id}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })()}

                {/* Scenario 3: No pending activity but cadence is active */}
                {!nextActivity && currentCadenceStep && (() => {
                  const CadIcon = getChannelIcon(currentCadenceStep.channel);
                  const totalSteps = cadenceSteps.filter(s => s.cadence_flow_id === currentCadenceStep.cadence_flow_id).length;
                  const stepIndex = cadenceSteps
                    .filter(s => s.cadence_flow_id === currentCadenceStep.cadence_flow_id)
                    .findIndex(s => s.id === currentCadenceStep.id) + 1;

                  return (
                    <Card className="border-blue-500/50 bg-blue-500/5">
                      <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-medium flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-blue-400" />
                          Próxima Ação Recomendada
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="h-9 w-9 rounded-lg bg-blue-500/15 flex items-center justify-center shrink-0">
                            <CadIcon className="h-4.5 w-4.5 text-blue-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium">
                              {currentCadenceStep.subject || `${getChannelLabel(currentCadenceStep.channel)} de follow-up`}
                            </p>
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Step {stepIndex} de {totalSteps} • Dia {currentCadenceStep.day_number} da cadência • {getChannelLabel(currentCadenceStep.channel)}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full border-blue-500/30 text-blue-400 hover:bg-blue-500/10"
                          onClick={handleCreateFromCadence}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Criar Atividade
                        </Button>
                      </CardContent>
                    </Card>
                  );
                })()}

                {/* New Activity Button */}
                <Button 
                  variant="outline" 
                  className="w-full" 
                  onClick={handleCreateActivity}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Nova Atividade
                </Button>

                {/* Stage Objective from Sales Canvas */}
                {stageConfig && (stageConfig.objective || stageConfig.exit_validation || stageConfig.stagnation_days || stageConfig.target_conversion_rate || stageConfig.observations) && (
                  <Card className="border-primary/50 bg-primary/5">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <Target className="h-4 w-4 text-primary" />
                        Objetivo desta Etapa
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {stageConfig.objective && (
                        <div className="bg-background/50 rounded-lg p-3">
                          <p className="text-sm">{stageConfig.objective}</p>
                        </div>
                      )}

                      {stageConfig.exit_validation && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground mb-1">
                            Critério para Avançar:
                          </p>
                          <div className="flex items-start gap-2 bg-success/10 rounded-lg p-3">
                            <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                            <p className="text-sm">{stageConfig.exit_validation}</p>
                          </div>
                        </div>
                      )}

                      <div className="flex gap-4 text-xs">
                        {stageConfig.stagnation_days && (
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <Clock className="h-3 w-3" />
                            Max {stageConfig.stagnation_days} dias
                          </div>
                        )}
                        {stageConfig.target_conversion_rate && (
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <Target className="h-3 w-3" />
                            Meta: {stageConfig.target_conversion_rate}%
                          </div>
                        )}
                      </div>

                      {stageConfig.observations && (
                        <div className="text-xs text-muted-foreground bg-muted/50 rounded p-2">
                          <BookOpen className="h-3 w-3 inline mr-1" />
                          {stageConfig.observations}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}


                {/* Cadence Progress Tracker */}
                {deal && (
                  (cadenceSteps.length > 0 || cadenceFlows.length > 0) ? (
                    <CadenceProgressTracker
                      dealId={deal.id}
                      cadenceSteps={cadenceSteps}
                      cadenceFlows={cadenceFlows}
                      progress={cadenceProgress}
                      onProgressUpdate={setCadenceProgress}
                    />
                  ) : (
                    <Card className="border-dashed">
                      <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                          <BookOpen className="h-4 w-4 text-muted-foreground" />
                          Fluxo de Cadência
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="py-4 text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Nenhum fluxo disponível
                        </p>
                        <p className="text-xs text-muted-foreground/70 mt-1">
                          {canvasExists === false
                            ? 'Não existe Sales Model Canvas ativo para este pipeline.'
                            : cadenceFlows.length === 0
                              ? 'Existe um canvas ativo, mas não há nenhum fluxo de cadência ativo.'
                              : 'Existem fluxos cadastrados, mas nenhum possui steps configurados.'}
                        </p>
                      </CardContent>
                    </Card>
                  )
                )}

                {/* Talk Tracks */}
                {talkTracks.length > 0 && (
                  <TalkTracksSection
                    talkTracks={talkTracks}
                    onCopy={handleCopyText}
                    onIncrementUse={handleIncrementTalkTrackUse}
                  />
                )}

                {/* Activity History */}
                {activityHistory.length > 0 && (
                  <Card>
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <History className="h-4 w-4 text-muted-foreground" />
                        Histórico de Atividades ({activityHistory.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="max-h-[400px] overflow-y-auto">
                        <div className="space-y-2 px-6 py-4">
                          {activityHistory.map((activity) => {
                            const ActivityIcon = getChannelIcon(activity.type || 'email');
                            const isOverdueActivity = activity.due_date && new Date(activity.due_date) < new Date() && !activity.done;
                            const isToggling = togglingActivityId === activity.id;
                            
                            return (
                              <div 
                                key={activity.id} 
                                className={`group flex items-center gap-3 p-2 rounded-lg cursor-pointer hover:bg-muted transition-colors ${
                                  activity.done 
                                    ? 'bg-muted/30' 
                                    : isOverdueActivity 
                                      ? 'bg-destructive/5 border border-destructive/20' 
                                      : 'bg-muted/50'
                                }`}
                                onClick={() => handleEditActivity(activity)}
                              >
                                <div 
                                  className="shrink-0"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleActivityDone(activity);
                                  }}
                                >
                                  {isToggling ? (
                                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                                  ) : (
                                    <Checkbox
                                      checked={activity.done}
                                      className="h-5 w-5"
                                    />
                                  )}
                                </div>
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                  activity.done 
                                    ? 'bg-success/10' 
                                    : isOverdueActivity 
                                      ? 'bg-destructive/10' 
                                      : 'bg-primary/10'
                                }`}>
                                  <ActivityIcon className={`h-4 w-4 ${
                                    activity.done 
                                      ? 'text-success' 
                                      : isOverdueActivity 
                                        ? 'text-destructive' 
                                        : 'text-primary'
                                  }`} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-sm font-medium truncate ${activity.done ? 'text-muted-foreground line-through' : ''}`}>
                                    {activity.subject || activity.type || 'Atividade'}
                                  </p>
                                  {activity.due_date && (
                                    <p className={`text-xs ${
                                      isOverdueActivity 
                                        ? 'text-destructive' 
                                        : 'text-muted-foreground'
                                    }`}>
                                      {format(new Date(activity.due_date + 'T12:00:00'), "dd 'de' MMM", { locale: ptBR })}
                                    </p>
                                  )}
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleEditActivity(activity);
                                  }}
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </Button>
                                <Badge 
                                  variant={activity.done ? 'secondary' : isOverdueActivity ? 'destructive' : 'outline'}
                                  className="shrink-0 text-xs"
                                >
                                  {activity.done ? 'Feito' : isOverdueActivity ? 'Atrasado' : 'Pendente'}
                                </Badge>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Deal Notes Section */}
                {deal && (
                  <DealNotesSection
                    dealPipedriveId={deal.pipedrive_id}
                    clientId={clientId}
                    open={open}
                  />
                )}

                {/* Empty state - Canvas not found for this pipeline */}
                {canvasExists === false && (
                  <Card className="border-dashed border-warning/50 bg-warning/5">
                    <CardContent className="py-8 text-center space-y-4">
                      <Layers className="h-10 w-10 mx-auto text-warning" />
                      <div>
                        <p className="text-sm font-medium mb-1">
                          Nenhum Sales Canvas para este pipeline
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {pipelineName 
                            ? `O pipeline "${pipelineName}" não possui um Sales Canvas configurado.`
                            : 'Este pipeline não possui um Sales Canvas configurado.'}
                        </p>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2 justify-center">
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={handleOpenSalesCanvas}
                        >
                          <ExternalLink className="h-4 w-4 mr-2" />
                          Abrir Sales Canvas
                        </Button>
                        <Button 
                          size="sm"
                          onClick={handleCreateCanvas}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Criar Canvas
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}
                
                {/* Empty state - Canvas exists but no config for this stage */}
                {canvasExists === true && !stageConfig && cadenceSteps.length === 0 && talkTracks.length === 0 && (
                  <Card className="border-dashed">
                    <CardContent className="py-8 text-center space-y-4">
                      <Target className="h-8 w-8 mx-auto text-muted-foreground" />
                      <div>
                        <p className="text-sm font-medium mb-1">Etapa não configurada</p>
                        <p className="text-xs text-muted-foreground">
                          O Sales Canvas existe, mas esta etapa "{stageName}" ainda não possui objetivos, cadências ou talk tracks.
                        </p>
                      </div>
                      <Button 
                        variant="outline" 
                        size="sm"
                        onClick={handleOpenSalesCanvas}
                      >
                        <ExternalLink className="h-4 w-4 mr-2" />
                        Configurar Etapa
                      </Button>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </div>
        </ScrollArea>
      </DialogContent>

      {/* Activity Dialog */}
      <ActivityDialog
        open={activityDialogOpen}
        onOpenChange={(open) => {
          setActivityDialogOpen(open);
          if (!open) setCadencePreFill(null);
        }}
        activity={editingActivity}
        onSave={handleSaveActivity}
        onDelete={handleDeleteActivity}
        isLoading={isMutating}
        preFill={cadencePreFill}
      />

      {/* Won Confirmation Dialog */}
      <Dialog open={wonDialogOpen} onOpenChange={setWonDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-success" />
              Confirmar WON
            </DialogTitle>
            <DialogDescription>
              Revise os dados do deal antes de confirmar como ganho.
            </DialogDescription>
          </DialogHeader>
          {deal && (
            <div className="space-y-3 py-2">
              <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                <div className="flex items-start gap-2">
                  <Target className="h-4 w-4 mt-0.5 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Deal</p>
                    <p className="text-sm font-medium">{deal.title || '—'}</p>
                  </div>
                </div>
                {deal.organization_name && (
                  <div className="flex items-start gap-2">
                    <Building2 className="h-4 w-4 mt-0.5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Organização</p>
                      <p className="text-sm font-medium">{deal.organization_name}</p>
                    </div>
                  </div>
                )}
                {deal.person_name && (
                  <div className="flex items-start gap-2">
                    <User className="h-4 w-4 mt-0.5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Contato</p>
                      <p className="text-sm font-medium">{deal.person_name}</p>
                    </div>
                  </div>
                )}
                <div className="flex items-start gap-2">
                  <DollarSign className="h-4 w-4 mt-0.5 text-muted-foreground" />
                  <div>
                    <p className="text-xs text-muted-foreground">Valor da Venda</p>
                    <p className="text-sm font-bold">{deal.amount ? formatCurrency(deal.amount) : '—'}</p>
                  </div>
                </div>
                {stageName && (
                  <div className="flex items-start gap-2">
                    <Layers className="h-4 w-4 mt-0.5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Etapa Atual</p>
                      <p className="text-sm font-medium">{stageName}</p>
                    </div>
                  </div>
                )}
                {deal.expected_close_date && (
                  <div className="flex items-start gap-2">
                    <CalendarIcon className="h-4 w-4 mt-0.5 text-muted-foreground" />
                    <div>
                      <p className="text-xs text-muted-foreground">Previsão de Fechamento</p>
                      <p className="text-sm font-medium">
                        {format(new Date(deal.expected_close_date), "dd/MM/yyyy", { locale: ptBR })}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          <DialogFooter className="flex gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={handleWonEditAndClose}
            >
              <Edit2 className="h-4 w-4 mr-2" />
              Editar
            </Button>
            <Button
              className="bg-success hover:bg-success/90 text-success-foreground"
              onClick={handleMarkAsWon}
              disabled={isUpdatingStatus}
            >
              {isUpdatingStatus ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Trophy className="h-4 w-4 mr-2" />
              )}
              Confirmar WON
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Lost Reason Dialog */}
      <Dialog open={lostDialogOpen} onOpenChange={setLostDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Motivo da Perda</DialogTitle>
            <DialogDescription>
              Informe o motivo pelo qual este deal foi perdido.
            </DialogDescription>
          </DialogHeader>
          <Textarea 
            placeholder="Por que este deal foi perdido?"
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
            className="min-h-[100px]"
          />
          <DialogFooter>
            <Button 
              variant="outline" 
              onClick={() => {
                setLostDialogOpen(false);
                setLostReason('');
              }}
            >
              Cancelar
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleMarkAsLost}
              disabled={!lostReason.trim() || isUpdatingStatus}
            >
              {isUpdatingStatus ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <XCircle className="h-4 w-4 mr-2" />
              )}
              Confirmar Perda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apagar Deal</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja apagar este deal? Essa ação irá remover o deal também do Pipedrive e não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancelar
            </Button>
            <Button 
              variant="destructive" 
              onClick={handleDelete}
              disabled={isUpdatingStatus}
            >
              {isUpdatingStatus ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4 mr-2" />
              )}
              Apagar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
