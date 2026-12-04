import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Plus, Trash2, Copy } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface StepCopy {
  id: string;
  step_id: string;
  version_label: string;
  subject: string | null;
  copy_template: string | null;
  sort_order: number;
}

type StepCopyField = 'version_label' | 'subject' | 'copy_template';

interface CadenceStepCopyVersionsProps {
  stepId: string;
  channel: string;
}

export function CadenceStepCopyVersions({ stepId, channel }: CadenceStepCopyVersionsProps) {
  const [copies, setCopies] = useState<StepCopy[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeVersion, setActiveVersion] = useState<string>('');

  useEffect(() => {
    fetchCopies();
  }, [stepId]);

  const fetchCopies = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('canvas_cadence_step_copies')
        .select('*')
        .eq('step_id', stepId)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      setCopies(data || []);
      if (data && data.length > 0) {
        setActiveVersion(data[0].id);
      }
    } catch (error) {
      console.error('Error fetching copies:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddVersion = async () => {
    const nextLabel = `Version ${String.fromCharCode(65 + copies.length)}`;
    try {
      const { data, error } = await supabase
        .from('canvas_cadence_step_copies')
        .insert({
          step_id: stepId,
          version_label: nextLabel,
          sort_order: copies.length,
        })
        .select()
        .single();

      if (error) throw error;
      setCopies(prev => [...prev, data]);
      setActiveVersion(data.id);
      toast.success(`${nextLabel} adicionada!`);
    } catch (error) {
      console.error('Error adding version:', error);
      toast.error('Erro ao adicionar versão');
    }
  };

  const handleUpdateVersion = async (id: string, field: StepCopyField, value: string) => {
    try {
      const updatedAt = new Date().toISOString();
      const updates = field === 'version_label'
        ? { version_label: value, updated_at: updatedAt }
        : field === 'subject'
          ? { subject: value || null, updated_at: updatedAt }
          : { copy_template: value || null, updated_at: updatedAt };
      const { error } = await supabase
        .from('canvas_cadence_step_copies')
        .update(updates)
        .eq('id', id);

      if (error) throw error;
      setCopies(prev => prev.map(c => c.id === id ? { ...c, [field]: value || null } : c));
    } catch (error) {
      console.error('Error updating version:', error);
      toast.error('Erro ao atualizar versão');
    }
  };

  const handleDeleteVersion = async (id: string) => {
    try {
      const { error } = await supabase
        .from('canvas_cadence_step_copies')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setCopies(prev => prev.filter(c => c.id !== id));
      if (activeVersion === id && copies.length > 1) {
        setActiveVersion(copies.find(c => c.id !== id)?.id || '');
      }
      toast.success('Versão removida!');
    } catch (error) {
      console.error('Error deleting version:', error);
      toast.error('Erro ao remover versão');
    }
  };

  const handleCopyText = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Texto copiado!');
  };

  if (loading) return null;
  if (copies.length === 0 && channel === 'call') return null;

  return (
    <div className="space-y-3 mt-4 border-t border-border pt-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-foreground">Versões de Copy</h4>
        <Button variant="outline" size="sm" onClick={handleAddVersion}>
          <Plus className="h-3 w-3 mr-1" />
          Adicionar Versão
        </Button>
      </div>

      {copies.length > 0 ? (
        <Tabs value={activeVersion} onValueChange={setActiveVersion}>
          <TabsList className="w-full justify-start">
            {copies.map(copy => (
              <TabsTrigger key={copy.id} value={copy.id} className="text-xs">
                {copy.version_label}
              </TabsTrigger>
            ))}
          </TabsList>

          {copies.map(copy => (
            <TabsContent key={copy.id} value={copy.id} className="space-y-3 mt-3">
              <div className="flex items-center justify-between">
                <Input
                  value={copy.version_label}
                  onChange={(e) => handleUpdateVersion(copy.id, 'version_label', e.target.value)}
                  className="max-w-[200px] h-8 text-sm"
                  placeholder="Label da versão"
                />
                <div className="flex items-center gap-1">
                  {copy.copy_template && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleCopyText(copy.copy_template!)}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={() => handleDeleteVersion(copy.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {(channel === 'email' || channel === 'linkedin') && (
                <div>
                  <label className="text-xs font-medium mb-1 block text-muted-foreground">Assunto</label>
                  <Input
                    value={copy.subject || ''}
                    onChange={(e) => handleUpdateVersion(copy.id, 'subject', e.target.value)}
                    placeholder="Assunto do email"
                    className="text-sm"
                  />
                </div>
              )}

              <div>
                <label className="text-xs font-medium mb-1 block text-muted-foreground">Template</label>
                <Textarea
                  value={copy.copy_template || ''}
                  onChange={(e) => handleUpdateVersion(copy.id, 'copy_template', e.target.value)}
                  placeholder="Template da mensagem..."
                  rows={4}
                  className="text-sm"
                />
              </div>
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        <p className="text-xs text-muted-foreground">
          Adicione versões alternativas de copy para testar diferentes abordagens (A/B testing).
        </p>
      )}
    </div>
  );
}
