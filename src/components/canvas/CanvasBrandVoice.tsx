import { useEffect, useState } from 'react';
import { useBrandVoice, BrandVoiceExample, LearnedRule } from '@/hooks/useBrandVoice';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Plus, Trash2, Save, Sparkles, GraduationCap } from 'lucide-react';

interface CanvasBrandVoiceProps {
  clientId: string;
}

const CHANNELS = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'email', label: 'E-mail' },
  { value: 'other', label: 'Outro' },
] as const;

// Comunicação com clientes finais é sempre em inglês por padrão (decisão 2026-07-03)
const LANGUAGES = [
  { value: 'en', label: 'Inglês' },
  { value: 'pt-BR', label: 'Português (BR)' },
  { value: 'es', label: 'Espanhol' },
];

export function CanvasBrandVoice({ clientId }: CanvasBrandVoiceProps) {
  const { brandVoice, isLoading, save } = useBrandVoice(clientId);

  const [tone, setTone] = useState('');
  const [language, setLanguage] = useState('en');
  // Nome com que a conta assina. NÃO é quem opera: na Northstar a Casey opera
  // e as mensagens têm que sair como Alex, que é a gestora.
  const [senderName, setSenderName] = useState('');
  const [voiceDescription, setVoiceDescription] = useState('');
  const [dosText, setDosText] = useState('');
  const [dontsText, setDontsText] = useState('');
  const [examples, setExamples] = useState<BrandVoiceExample[]>([]);
  const [learnedRules, setLearnedRules] = useState<LearnedRule[]>([]);

  useEffect(() => {
    if (!brandVoice) return;
    setTone(brandVoice.tone ?? '');
    setLanguage(brandVoice.language ?? 'en');
    setSenderName(brandVoice.sender_name ?? '');
    setVoiceDescription(brandVoice.voice_description ?? '');
    setDosText((brandVoice.dos ?? []).join('\n'));
    setDontsText((brandVoice.donts ?? []).join('\n'));
    setExamples(brandVoice.example_messages ?? []);
    setLearnedRules(brandVoice.learned_rules ?? []);
  }, [brandVoice]);

  const removeLearnedRule = async (index: number) => {
    const next = learnedRules.filter((_, i) => i !== index);
    setLearnedRules(next);
    try {
      await save.mutateAsync({ learned_rules: next });
      toast.success('Regra removida');
    } catch {
      toast.error('Erro ao remover regra');
      setLearnedRules(learnedRules);
    }
  };

  const toLines = (text: string) =>
    text.split('\n').map(l => l.trim()).filter(Boolean);

  const handleSave = async () => {
    try {
      await save.mutateAsync({
        tone: tone.trim() || null,
        language,
        sender_name: senderName.trim() || null,
        voice_description: voiceDescription.trim() || null,
        dos: toLines(dosText),
        donts: toLines(dontsText),
        example_messages: examples.filter(e => e.text.trim()),
      });
      toast.success('Brand voice salvo!');
    } catch (error) {
      console.error('Error saving brand voice:', error);
      toast.error('Erro ao salvar brand voice');
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            Brand Voice
          </CardTitle>
          <CardDescription>
            Como esta conta se comunica. O Copiloto de Vendas usa isso para
            redigir as mensagens sugeridas aos SDRs e AEs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">
                Tom de voz
              </label>
              <Input
                value={tone}
                onChange={e => setTone(e.target.value)}
                placeholder="Ex.: caloroso, direto, consultivo"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-sm font-medium text-muted-foreground mb-2 block">
                Assinar como
              </label>
              <Input
                value={senderName}
                onChange={e => setSenderName(e.target.value)}
                placeholder="Ex.: Alex"
              />
              <p className="text-xs text-muted-foreground mt-1">
                O nome com que as mensagens desta conta são assinadas, seja quem
                for que esteja operando o Copiloto. Em branco, o Copiloto não
                assina e não inventa nome.
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">
                Idioma das mensagens
              </label>
              <Select value={language} onValueChange={setLanguage}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map(l => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-2 block">
              Descrição da voz
            </label>
            <Textarea
              value={voiceDescription}
              onChange={e => setVoiceDescription(e.target.value)}
              placeholder="Descreva a personalidade da marca ao se comunicar: como ela fala, o que valoriza, como trata o cliente..."
              rows={4}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">
                Sempre fazer (um por linha)
              </label>
              <Textarea
                value={dosText}
                onChange={e => setDosText(e.target.value)}
                placeholder={'Chamar pelo primeiro nome\nMensagens curtas\nTerminar com pergunta'}
                rows={5}
              />
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground mb-2 block">
                Nunca fazer (um por linha)
              </label>
              <Textarea
                value={dontsText}
                onChange={e => setDontsText(e.target.value)}
                placeholder={'Usar gíria\nParecer robô\nPressionar por resposta'}
                rows={5}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mensagens de exemplo</CardTitle>
          <CardDescription>
            Exemplos reais de mensagens no tom certo — a IA imita esses exemplos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {examples.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhum exemplo ainda. Adicione mensagens boas que já foram enviadas
              nessa conta.
            </p>
          )}
          {examples.map((example, index) => (
            <div key={index} className="flex gap-2 items-start">
              <div className="w-36 shrink-0">
                <Select
                  value={example.channel}
                  onValueChange={value =>
                    setExamples(prev =>
                      prev.map((e, i) =>
                        i === index ? { ...e, channel: value as BrandVoiceExample['channel'] } : e,
                      ),
                    )
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHANNELS.map(c => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Textarea
                value={example.text}
                onChange={e =>
                  setExamples(prev =>
                    prev.map((ex, i) => (i === index ? { ...ex, text: e.target.value } : ex)),
                  )
                }
                placeholder="Cole aqui a mensagem de exemplo..."
                rows={3}
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setExamples(prev => prev.filter((_, i) => i !== index))}
                aria-label="Remover exemplo"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setExamples(prev => [...prev, { channel: 'whatsapp', text: '' }])}
          >
            <Plus className="h-4 w-4 mr-2" />
            Adicionar exemplo
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5" />
            Regras aprendidas com feedback
          </CardTitle>
          <CardDescription>
            Aprovadas pelo time direto no Copiloto (botão "Dar feedback" na
            sugestão). Valem em todas as mensagens desta conta — remova as que
            não fizerem mais sentido.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {learnedRules.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma regra aprendida ainda.
            </p>
          ) : (
            learnedRules.map((rule, index) => (
              <div key={index} className="flex items-start gap-2 rounded-md border border-border px-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{rule.rule}</p>
                  {rule.created_at && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      aprendida em {rule.created_at.slice(0, 10)}
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() => removeLearnedRule(index)}
                  aria-label="Remover regra"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={save.isPending}>
          <Save className="h-4 w-4 mr-2" />
          {save.isPending ? 'Salvando...' : 'Salvar brand voice'}
        </Button>
      </div>
    </div>
  );
}
