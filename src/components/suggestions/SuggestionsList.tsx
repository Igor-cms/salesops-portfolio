import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SuggestionResponseHistory } from "./SuggestionResponseHistory";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { 
  Loader2, Clock, CheckCircle2, XCircle, 
  Calendar, MessageSquare, Send, ThumbsUp, ThumbsDown, Image, Sparkles, Copy, Check, PlayCircle, Trash2
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type SuggestionStatus = "pending" | "in_progress" | "done" | "future" | "rejected";
type SuggestionStatusFilter = SuggestionStatus | "all";

interface Suggestion {
  id: string;
  page_route: string;
  content: string;
  status: SuggestionStatus;
  owner_response: string | null;
  owner_responded_at: string | null;
  user_reply: string | null;
  user_replied_at: string | null;
  goal_achieved: boolean | null;
  created_at: string;
  user_id: string;
  screenshot_url: string | null;
  ai_generated_prompt: string | null;
  user_observation: string | null;
  priority: number | null;
  profiles?: {
    full_name: string | null;
    email: string;
  } | null;
}

interface SuggestionsListProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const statusConfig = {
  pending: { label: "Pendente", icon: Clock, color: "bg-yellow-500/20 text-yellow-500" },
  in_progress: { label: "Em Processo", icon: PlayCircle, color: "bg-orange-500/20 text-orange-500" },
  done: { label: "Concluído", icon: CheckCircle2, color: "bg-green-500/20 text-green-500" },
  future: { label: "Futuro", icon: Calendar, color: "bg-blue-500/20 text-blue-500" },
  rejected: { label: "Não será feito", icon: XCircle, color: "bg-red-500/20 text-red-500" },
};

function isSuggestionStatus(value: string): value is SuggestionStatus {
  return Object.prototype.hasOwnProperty.call(statusConfig, value);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const pageNames: Record<string, string> = {
  "/": "Dashboard",
  "/planning": "Planning",
  "/pipeline": "Pipeline",
  "/calendar": "Schedule",
  "/tasks": "Tasks",
  "/team": "Team",
  "/clients": "Clients",
  "/commissions": "Commissions",
  "/chat": "AI Chat",
  "/settings": "Settings",
};

function CopyPromptButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="ml-auto p-1 rounded hover:bg-muted transition-colors"
      title="Copiar prompt"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5 text-muted-foreground" />}
    </button>
  );
}

export function SuggestionsList({ open, onOpenChange }: SuggestionsListProps) {
  const { user, isOwner, roles } = useAuth();
  const isDeveloper = roles.includes('developer');
  const canManageSuggestions = isOwner || isDeveloper;
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedSuggestion, setSelectedSuggestion] = useState<Suggestion | null>(null);
  const [replyText, setReplyText] = useState("");
  const [ownerResponse, setOwnerResponse] = useState("");
  const [ownerStatus, setOwnerStatus] = useState<SuggestionStatus | "">("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<SuggestionStatusFilter>("all");
  const [deletingSuggestionId, setDeletingSuggestionId] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from("suggestions").delete().eq("id", id);
      if (error) throw error;
      toast.success("Sugestão excluída!");
      setSuggestions(prev => prev.filter(s => s.id !== id));
      if (selectedSuggestion?.id === id) setSelectedSuggestion(null);
    } catch (error) {
      console.error("Error deleting suggestion:", error);
      toast.error("Erro ao excluir sugestão");
    } finally {
      setDeletingSuggestionId(null);
    }
  };
  const [pageFilter, setPageFilter] = useState<string>("all");
  const [userFilter, setUserFilter] = useState<string>("all");

  const handlePriorityChange = async (id: string, val: string) => {
    const priority = val === "none" ? null : Number(val);
    if (priority !== null && ![1, 2, 3].includes(priority)) return;
    try {
      const { error } = await supabase
        .from("suggestions")
        .update({ priority: priority === null ? null : String(priority) })
        .eq("id", id);
      if (error) throw error;
      setSuggestions(prev =>
        prev.map(s => s.id === id ? { ...s, priority } : s)
      );
      toast.success("Prioridade atualizada!");
    } catch (error) {
      console.error("Error updating priority:", error);
      toast.error(`Erro ao atualizar prioridade: ${getErrorMessage(error)}`);
    }
  };

  const uniquePages = [...new Set(suggestions.map(s => s.page_route))];
  const uniqueUsers = canManageSuggestions 
    ? [...new Map(suggestions
        .filter(s => s.profiles)
        .map(s => [s.user_id, { id: s.user_id, full_name: s.profiles?.full_name, email: s.profiles?.email }])
      ).values()]
    : [];

  const filteredSuggestions = suggestions
    .filter(s => {
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (pageFilter !== "all" && s.page_route !== pageFilter) return false;
      if (userFilter !== "all" && s.user_id !== userFilter) return false;
      return true;
    })
    .sort((a, b) => {
      const pa = a.priority ?? 999;
      const pb = b.priority ?? 999;
      if (pa !== pb) return pa - pb;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

  useEffect(() => {
    if (open) {
      fetchSuggestions();
    }
  }, [open]);

  const fetchSuggestions = async () => {
    setIsLoading(true);
    try {
      const query = supabase
        .from("suggestions")
        .select(`
          *,
          profiles:user_id (full_name, email)
        `)
        .order("created_at", { ascending: false });

      const { data, error } = await query;

      if (error) throw error;
      const normalized = (data ?? []).flatMap((row): Suggestion[] => {
        if (!isSuggestionStatus(row.status)) return [];
        const priority = row.priority === null ? null : Number(row.priority);
        return [{
          ...row,
          status: row.status,
          priority: priority !== null && Number.isFinite(priority) ? priority : null,
        }];
      });
      setSuggestions(normalized);
    } catch (error) {
      console.error("Error fetching suggestions:", error);
      toast.error("Erro ao carregar sugestões");
    } finally {
      setIsLoading(false);
    }
  };

  const handleOwnerRespond = async () => {
    if (!selectedSuggestion || !ownerStatus) return;

    setIsSubmitting(true);
    try {
      const now = new Date().toISOString();
      // Credit the resolver as +1 activity only when the suggestion is marked
      // done AND the resolver has the 'developer' role. Clear the credit
      // otherwise (e.g. reopened, or resolved by a non-developer).
      const isCredited = ownerStatus === "done" && isDeveloper;

      const { error } = await supabase
        .from("suggestions")
        .update({
          status: ownerStatus,
          owner_response: ownerResponse.trim() || null,
          owner_responded_at: now,
          resolved_by: isCredited ? user?.id ?? null : null,
          resolved_at: isCredited ? now : null,
        })
        .eq("id", selectedSuggestion.id);

      if (error) throw error;

      toast.success("Resposta enviada!");
      setSelectedSuggestion(null);
      setOwnerResponse("");
      setOwnerStatus("");
      fetchSuggestions();
    } catch (error) {
      console.error("Error responding:", error);
      toast.error(`Erro ao responder: ${getErrorMessage(error)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUserReply = async (goalAchieved: boolean | null) => {
    if (!selectedSuggestion) return;

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from("suggestions")
        .update({
          user_reply: replyText.trim() || null,
          user_replied_at: new Date().toISOString(),
          goal_achieved: goalAchieved,
        })
        .eq("id", selectedSuggestion.id);

      if (error) throw error;

      toast.success("Feedback enviado!");
      setSelectedSuggestion(null);
      setReplyText("");
      fetchSuggestions();
    } catch (error) {
      console.error("Error replying:", error);
      toast.error(`Erro ao enviar feedback: ${getErrorMessage(error)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openDetail = (suggestion: Suggestion) => {
    setSelectedSuggestion(suggestion);
    setOwnerStatus(suggestion.status);
    setOwnerResponse(suggestion.owner_response || "");
    setReplyText(suggestion.user_reply || "");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] h-[85vh] max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>
            {canManageSuggestions ? "Gerenciar Sugestões" : "Minhas Sugestões"}
          </DialogTitle>
          <DialogDescription>
            {canManageSuggestions 
              ? "Revise e responda às sugestões dos usuários"
              : "Acompanhe o status das suas sugestões"
            }
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : suggestions.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            {canManageSuggestions ? "Nenhuma sugestão recebida" : "Você ainda não enviou nenhuma sugestão"}
          </div>
        ) : selectedSuggestion ? (
          <div className="flex flex-col min-h-0 flex-1 overflow-hidden">
            <div className="flex items-center justify-between flex-shrink-0">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSuggestion(null)}
                className="w-fit"
              >
                ← Voltar
              </Button>
              {canManageSuggestions && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => setDeletingSuggestionId(selectedSuggestion.id)}
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Excluir
                </Button>
              )}
            </div>

            <ScrollArea type="always" className="flex-1 mt-4 pr-4 min-h-0">
              <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{pageNames[selectedSuggestion.page_route] || selectedSuggestion.page_route}</Badge>
                <Badge className={statusConfig[selectedSuggestion.status].color}>
                  {statusConfig[selectedSuggestion.status].label}
                </Badge>
              </div>

              {canManageSuggestions && selectedSuggestion.profiles && (
                <p className="text-sm text-muted-foreground">
                  De: {selectedSuggestion.profiles.full_name || selectedSuggestion.profiles.email}
                </p>
              )}

              <div className="bg-muted rounded-lg p-3">
                <p className="text-sm font-medium mb-1">Sugestão:</p>
                <p className="text-sm">{selectedSuggestion.content}</p>
                {selectedSuggestion.screenshot_url && (
                  <div className="mt-3">
                    <a 
                      href={selectedSuggestion.screenshot_url} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="block"
                    >
                      <img
                        src={selectedSuggestion.screenshot_url}
                        alt="Screenshot da sugestão"
                        className="max-h-48 rounded-md border hover:opacity-90 transition-opacity cursor-pointer"
                      />
                    </a>
                  </div>
                )}
                <p className="text-xs text-muted-foreground mt-2">
                  {format(new Date(selectedSuggestion.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                </p>
              </div>

              {selectedSuggestion.ai_generated_prompt && (
                <div className="bg-accent/30 rounded-lg p-3 relative group">
                  <div className="flex items-center gap-2 mb-1">
                    <Sparkles className="h-4 w-4 text-primary" />
                    <p className="text-sm font-medium">Prompt para desenvolvimento</p>
                    <CopyPromptButton text={selectedSuggestion.ai_generated_prompt} />
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{selectedSuggestion.ai_generated_prompt}</p>
                </div>
              )}

              {selectedSuggestion.user_observation && (
                <div className="bg-muted/50 rounded-lg p-3">
                  <p className="text-sm font-medium mb-1">Observação do autor:</p>
                  <p className="text-sm">{selectedSuggestion.user_observation}</p>
                </div>
              )}
              {selectedSuggestion.owner_response && (
                <div className="bg-primary/10 rounded-lg p-3">
                  <p className="text-sm font-medium mb-1">Resposta do Desenvolvedor:</p>
                  <p className="text-sm">{selectedSuggestion.owner_response}</p>
                  {selectedSuggestion.owner_responded_at && (
                    <p className="text-xs text-muted-foreground mt-2">
                      {format(new Date(selectedSuggestion.owner_responded_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                    </p>
                  )}
                </div>
              )}

              {/* Response history */}
              <SuggestionResponseHistory suggestionId={selectedSuggestion.id} />

              {selectedSuggestion.user_reply && (
                <div className="bg-secondary/50 rounded-lg p-3">
                  <p className="text-sm font-medium mb-1">
                    Seu feedback:
                    {selectedSuggestion.goal_achieved !== null && (
                      <Badge className={`ml-2 ${selectedSuggestion.goal_achieved ? 'bg-green-500/20 text-green-500' : 'bg-orange-500/20 text-orange-500'}`}>
                        {selectedSuggestion.goal_achieved ? "Meta atingida" : "Meta não atingida"}
                      </Badge>
                    )}
                  </p>
                  <p className="text-sm">{selectedSuggestion.user_reply}</p>
                </div>
              )}

              <Separator />

              {/* Owner/Developer response form */}
              {canManageSuggestions && (
                <div className="space-y-3">
                  <Label>Atualizar Status</Label>
                  <Select
                    value={ownerStatus}
                    onValueChange={(value) => {
                      if (isSuggestionStatus(value)) setOwnerStatus(value);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Pendente</SelectItem>
                      <SelectItem value="in_progress">Em Processo</SelectItem>
                      <SelectItem value="done">Concluído</SelectItem>
                      <SelectItem value="future">Será feito no futuro</SelectItem>
                      <SelectItem value="rejected">Não será feito</SelectItem>
                    </SelectContent>
                  </Select>

                  <Label>Comentário (opcional)</Label>
                  <Textarea
                    value={ownerResponse}
                    onChange={(e) => setOwnerResponse(e.target.value)}
                    placeholder="Adicione um comentário..."
                    rows={3}
                  />

                  <Button onClick={handleOwnerRespond} disabled={!ownerStatus || isSubmitting}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Salvar Resposta
                  </Button>
                </div>
              )}

              {/* User reply form - only for responded suggestions */}
              {!canManageSuggestions && (
                <div className="space-y-3">
                  <Label>Seu comentário</Label>
                  <Textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={
                      selectedSuggestion.status === "done"
                        ? "A mudança atendeu sua expectativa? Comente..."
                        : "Adicione um comentário..."
                    }
                    rows={3}
                  />

                  {selectedSuggestion.status === "done" ? (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => handleUserReply(true)}
                        disabled={isSubmitting}
                      >
                        <ThumbsUp className="mr-2 h-4 w-4" />
                        Meta Atingida
                      </Button>
                      <Button
                        variant="outline"
                        className="flex-1"
                        onClick={() => handleUserReply(false)}
                        disabled={isSubmitting}
                      >
                        <ThumbsDown className="mr-2 h-4 w-4" />
                        Meta Não Atingida
                      </Button>
                    </div>
                  ) : (
                    <Button onClick={() => handleUserReply(null)} disabled={isSubmitting}>
                      {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageSquare className="mr-2 h-4 w-4" />}
                      Enviar Comentário
                    </Button>
                  )}
                </div>
              )}
              </div>
            </ScrollArea>
          </div>
        ) : (
          <div className="flex flex-col min-h-0 flex-1 space-y-4">
            {/* Filters */}
            <div className="flex flex-wrap gap-2">
              <Select
                value={statusFilter}
                onValueChange={(value) => {
                  if (value === "all" || isSuggestionStatus(value)) setStatusFilter(value);
                }}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos Status</SelectItem>
                  <SelectItem value="pending">Pendente</SelectItem>
                  <SelectItem value="in_progress">Em Processo</SelectItem>
                  <SelectItem value="done">Concluído</SelectItem>
                  <SelectItem value="future">Futuro</SelectItem>
                  <SelectItem value="rejected">Não será feito</SelectItem>
                </SelectContent>
              </Select>

              <Select value={pageFilter} onValueChange={setPageFilter}>
                <SelectTrigger className="w-[140px]">
                  <SelectValue placeholder="Página" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas Páginas</SelectItem>
                  {uniquePages.map(page => (
                    <SelectItem key={page} value={page}>
                      {pageNames[page] || page}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {canManageSuggestions && uniqueUsers.length > 0 && (
                <Select value={userFilter} onValueChange={setUserFilter}>
                  <SelectTrigger className="w-[160px]">
                    <SelectValue placeholder="Usuário" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos Usuários</SelectItem>
                    {[...uniqueUsers].sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email)).map(user => (
                      <SelectItem key={user.id} value={user.id}>
                        {user.full_name || user.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {filteredSuggestions.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Nenhuma sugestão encontrada com os filtros selecionados
              </div>
            ) : (
              <ScrollArea className="flex-1 min-h-0">
                <div className="pr-4 w-full overflow-hidden">
                  <div className="space-y-3">
                    {filteredSuggestions.map((suggestion) => {
                      const StatusIcon = statusConfig[suggestion.status].icon;
                      return (
                        <div
                          key={suggestion.id}
                          className="border rounded-lg p-3 cursor-pointer hover:bg-muted/50 transition-colors overflow-hidden max-w-[510px]"
                          onClick={() => openDetail(suggestion)}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1">
                                {suggestion.priority && (
                                  <Badge variant="secondary" className="text-xs font-bold px-1.5">
                                    #{suggestion.priority}
                                  </Badge>
                                )}
                                <Badge variant="outline" className="text-xs">
                                  {pageNames[suggestion.page_route] || suggestion.page_route}
                                </Badge>
                                <Badge className={`text-xs ${statusConfig[suggestion.status].color}`}>
                                  <StatusIcon className="h-3 w-3 mr-1" />
                                  {statusConfig[suggestion.status].label}
                                </Badge>
                              </div>
                              <p className="text-sm truncate max-w-full">{suggestion.content}</p>
                              {suggestion.screenshot_url && (
                                <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">
                                  <Image className="h-3 w-3" />
                                  <span>Com screenshot</span>
                                </div>
                              )}
                            {canManageSuggestions && suggestion.profiles && (
                              <p className="text-xs text-muted-foreground mt-1">
                                {suggestion.profiles.full_name || suggestion.profiles.email}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground mt-1">
                              {format(new Date(suggestion.created_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                            </p>
                          </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {canManageSuggestions && (
                                <Select
                                  value={suggestion.priority?.toString() || "none"}
                                  onValueChange={(val) => handlePriorityChange(suggestion.id, val)}
                                >
                                  <SelectTrigger
                                    className="h-7 w-[70px] text-xs"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <SelectValue placeholder="—" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">—</SelectItem>
                                    <SelectItem value="1">P1</SelectItem>
                                    <SelectItem value="2">P2</SelectItem>
                                    <SelectItem value="3">P3</SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                              {suggestion.owner_responded_at && !suggestion.user_replied_at && !canManageSuggestions && (
                                <Badge variant="secondary" className="text-xs">
                                  Nova resposta
                                </Badge>
                              )}
                              {canManageSuggestions && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeletingSuggestionId(suggestion.id);
                                  }}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </ScrollArea>
            )}
          </div>
        )}
      </DialogContent>

      <AlertDialog open={!!deletingSuggestionId} onOpenChange={(open) => !open && setDeletingSuggestionId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir sugestão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta sugestão? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deletingSuggestionId && handleDelete(deletingSuggestionId)}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
