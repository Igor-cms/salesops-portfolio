import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Send, Loader2, MessageCircle } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";

interface Response {
  id: string;
  suggestion_id: string;
  user_id: string;
  message: string;
  created_at: string;
  profiles?: { full_name: string | null; email: string } | null;
}

export function SuggestionResponseHistory({ suggestionId }: { suggestionId: string }) {
  const { user } = useAuth();
  const [responses, setResponses] = useState<Response[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchResponses();
  }, [suggestionId]);

  const fetchResponses = async () => {
    setIsLoading(true);
    const { data } = await supabase
      .from("suggestion_responses")
      .select("*")
      .eq("suggestion_id", suggestionId)
      .order("created_at", { ascending: true });

    if (data) {
      // Fetch profile names for unique user IDs
      const userIds = [...new Set(data.map(r => r.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", userIds);

      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      setResponses(data.map(r => ({
        ...r,
        profiles: profileMap.get(r.user_id) || null,
      })));
    }
    setIsLoading(false);
  };

  const handleSend = async () => {
    if (!newMessage.trim() || !user) return;
    setIsSending(true);
    try {
      const { error } = await supabase.from("suggestion_responses").insert({
        suggestion_id: suggestionId,
        user_id: user.id,
        message: newMessage.trim(),
      });
      if (error) throw error;
      toast.success("Resposta enviada!");
      setNewMessage("");
      fetchResponses();
    } catch {
      toast.error("Erro ao enviar resposta");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-2">
      <Separator />
      <div className="flex items-center gap-2">
        <MessageCircle className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-medium">Histórico de Respostas</p>
        {responses.length > 0 && (
          <span className="text-xs text-muted-foreground">({responses.length})</span>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-2">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : responses.length > 0 ? (
        <div className="space-y-2 max-h-[200px] overflow-y-auto">
          {responses.map((r) => (
            <div key={r.id} className="rounded-lg border bg-muted/20 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-foreground">
                  {r.profiles?.full_name || r.profiles?.email || "Usuário"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {format(new Date(r.created_at), "dd/MM 'às' HH:mm", { locale: ptBR })}
                </p>
              </div>
              <p className="text-sm text-foreground">{r.message}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhuma resposta ainda.</p>
      )}

      {/* Reply input */}
      <div className="flex gap-2">
        <Textarea
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Escreva uma resposta..."
          rows={2}
          className="text-sm flex-1"
        />
        <Button
          size="sm"
          onClick={handleSend}
          disabled={!newMessage.trim() || isSending}
          className="self-end gap-1"
        >
          {isSending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}
