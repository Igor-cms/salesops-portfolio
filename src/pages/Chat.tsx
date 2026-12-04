import { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useClient } from '@/contexts/ClientContext';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import {
  Send,
  Loader2,
  Bot,
  User,
  Sparkles,
  Square,
  Copy,
  Check,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

export default function Chat() {
  const { profile, effectiveProfile, effectiveIsManager } = useAuth();
  const { selectedClient } = useClient();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevClientIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const buildGreeting = (clientName?: string) => {
    const displayName = effectiveProfile?.full_name || profile?.full_name;
    return `Hello${displayName ? ` ${displayName.split(' ')[0]}` : ''}! I'm your AI sales assistant. I can help you with:

• **Revenue Progress** - How you're tracking against targets
• **Priority Accounts** - Which deals to focus on today
• **Pipeline Analysis** - Gaps and opportunities
• **English Review** - Review and improve your English messages
• **Talk Tracks** - Answer questions about products, pricing, shipping

${clientName ? `I have context for **${clientName}**. ` : ''}What would you like to know?`;
  };

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([{
        id: '1',
        role: 'assistant',
        content: buildGreeting(selectedClient?.name),
        timestamp: new Date(),
      }]);
    }
  }, []);

  // Reset chat when global client changes
  useEffect(() => {
    if (prevClientIdRef.current !== null && prevClientIdRef.current !== selectedClient?.id) {
      setMessages([{
        id: Date.now().toString(),
        role: 'assistant',
        content: buildGreeting(selectedClient?.name),
        timestamp: new Date(),
      }]);
    }
    prevClientIdRef.current = selectedClient?.id ?? null;
  }, [selectedClient?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const fetchTalkTracks = async (clientId: string) => {
    try {
      const { data: objections } = await supabase
        .from('canvas_objections')
        .select('objection_category, objection_text, response_template')
        .eq('client_id', clientId);

      return (objections || []).map(o => ({
        category: o.objection_category,
        objection: o.objection_text,
        response: o.response_template,
      }));
    } catch (e) {
      console.error('Error fetching talk tracks:', e);
      return [];
    }
  };

  const handleStop = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim(),
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    const currentInput = input.trim();
    setInput('');
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      let contextData: Record<string, unknown> = {};
      const activeClientId = selectedClient?.id;

      if (activeClientId) {
        const currentMonth = new Date().getMonth() + 1;
        const currentYear = new Date().getFullYear();

        const [planningRes, dealsRes, talkTracks] = await Promise.all([
          supabase
            .from('monthly_planning')
            .select('*')
            .eq('client_id', activeClientId)
            .eq('year', currentYear)
            .eq('month', currentMonth)
            .maybeSingle(),
          supabase
            .from('pipedrive_deals')
            .select('*')
            .eq('client_id', activeClientId),
          fetchTalkTracks(activeClientId),
        ]);

        const planning = planningRes.data;
        const deals = dealsRes.data;

        const wonDeals = deals?.filter(d => d.status === 'won' && d.won_date?.startsWith(`${currentYear}-${String(currentMonth).padStart(2, '0')}`)) || [];
        const openDeals = deals?.filter(d => d.status === 'open') || [];

        contextData = {
          client: selectedClient?.name,
          planning,
          metrics: {
            revenueActual: wonDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
            revenueTarget: planning?.revenue_target || 0,
            ordersActual: wonDeals.length,
            pipelineValue: openDeals.reduce((sum, d) => sum + (Number(d.amount) || 0), 0),
            openDealsCount: openDeals.length,
          },
          talkTracks,
        };
      }

      const { data: { session } } = await supabase.auth.getSession();

      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session?.access_token || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          message: currentInput,
          context: contextData,
          isManager: effectiveIsManager,
        }),
        signal: controller.signal,
      });

      const data = await response.json();

      if (!response.ok && !data.reply) {
        throw new Error(data.error || `Error: ${response.status}`);
      }

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: data.reply || "I'm sorry, I couldn't process that request.",
        timestamp: new Date(),
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') {
        // User cancelled – no error message needed
        return;
      }
      console.error('Chat error:', error);
      const fallbackMessage: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `I apologize, but I'm having trouble right now. Please try again in a moment.`,
        timestamp: new Date(),
      };
      setMessages(prev => [...prev, fallbackMessage]);
    } finally {
      abortControllerRef.current = null;
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const suggestedQuestions = [
    "How am I tracking against my revenue target?",
    "Review this message in English: ...",
    "What are the shipping options for this client?",
    "Which accounts should I prioritize today?",
  ];

  return (
    <AppLayout>
      <div className="flex flex-col h-[calc(100vh-4rem)] animate-in">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold text-foreground flex items-center gap-2">
              <Sparkles className="h-8 w-8 text-primary" />
              AI Assistant
            </h1>
            <p className="text-muted-foreground mt-1">
              {selectedClient
                ? `Ask questions about ${selectedClient.name}'s data, review English messages, or check talk tracks`
                : 'Select a client to get personalized insights'
              }
            </p>
          </div>
        </div>

        {/* Chat Container */}
        <Card className="flex-1 flex flex-col overflow-hidden">
          <ScrollArea className="flex-1 p-4">
            <div className="space-y-4 max-w-3xl mx-auto">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    'flex gap-3',
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  )}
                >
                  {message.role === 'assistant' && (
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                      <Bot className="h-5 w-5 text-primary" />
                    </div>
                  )}
                  <div
                    className={cn(
                      'rounded-2xl px-4 py-3 max-w-[80%] relative group',
                      message.role === 'user'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted/80 border border-border/40'
                    )}
                  >
                    {message.role === 'assistant' ? (
                      <>
                        <div className="text-sm leading-relaxed text-foreground prose prose-sm max-w-none prose-headings:text-foreground prose-headings:font-semibold prose-headings:mt-3 prose-headings:mb-1 prose-p:my-1 prose-p:text-foreground prose-ul:my-1 prose-ol:my-1 prose-li:my-0 prose-li:text-foreground/90 prose-strong:text-foreground prose-a:text-primary prose-blockquote:border-l-primary/50 prose-blockquote:text-foreground/80 prose-code:text-primary prose-code:bg-primary/10 prose-code:rounded prose-code:px-1">
                          <ReactMarkdown>{message.content}</ReactMarkdown>
                        </div>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(message.content);
                            setCopiedId(message.id);
                            setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground"
                          title="Copiar resposta"
                        >
                          {copiedId === message.id ? (
                            <Check className="h-3.5 w-3.5 text-green-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </>
                    ) : (
                      <p className="text-sm whitespace-pre-wrap leading-relaxed">
                        {message.content}
                      </p>
                    )}
                  </div>
                  {message.role === 'user' && (
                    <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center flex-shrink-0">
                      <User className="h-5 w-5" />
                    </div>
                  )}
                </div>
              ))}

              {isLoading && (
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <Bot className="h-5 w-5 text-primary" />
                  </div>
                  <div className="bg-muted rounded-2xl px-4 py-3">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          </ScrollArea>

          {/* Suggested Questions */}
          {messages.length <= 1 && (
            <div className="px-4 py-2 border-t">
              <p className="text-xs text-muted-foreground mb-2">Suggested questions:</p>
              <div className="flex flex-wrap gap-2">
                {suggestedQuestions.map((q, i) => (
                  <Button
                    key={i}
                    variant="outline"
                    size="sm"
                    className="text-xs"
                    onClick={() => {
                      setInput(q);
                      inputRef.current?.focus();
                    }}
                  >
                    {q}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Input */}
          <CardContent className="border-t p-4">
            <div className="flex gap-2 max-w-3xl mx-auto items-end">
              <Textarea
                ref={inputRef}
                placeholder="Ask me anything about your sales data..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                disabled={isLoading}
                className="flex-1 min-h-[40px] max-h-[160px] resize-none"
                rows={1}
              />
              {isLoading ? (
                <Button type="button" variant="destructive" size="icon" onClick={handleStop} className="shrink-0">
                  <Square className="h-4 w-4" />
                </Button>
              ) : (
                <Button onClick={handleSend} disabled={!input.trim()} size="icon" className="shrink-0">
                  <Send className="h-4 w-4" />
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
