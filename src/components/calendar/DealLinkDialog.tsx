import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, Link2, Search } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { notifyOrgEmailStatus } from "@/lib/orgEmailToast";

interface Deal {
  id: string;
  pipedrive_id: string;
  title: string | null;
  organization_name: string | null;
  amount: number | null;
  currency: string | null;
}

interface DealLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meetingId: string;
  clientId: string;
  onLinked: () => void;
}

export function DealLinkDialog({
  open,
  onOpenChange,
  meetingId,
  clientId,
  onLinked,
}: DealLinkDialogProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [isLoadingDeals, setIsLoadingDeals] = useState(false);
  const queryClient = useQueryClient();

  // Reset state when dialog opens
  useEffect(() => {
    if (open) {
      setSearchQuery("");
      setSelectedDealId(null);
    }
  }, [open]);

  // Server-side search with debounce
  useEffect(() => {
    if (!open || !clientId) return;

    setIsLoadingDeals(true);

    const timer = setTimeout(async () => {
      try {
        let query = supabase
          .from("pipedrive_deals")
          .select("id, pipedrive_id, title, organization_name, amount, currency")
          .eq("client_id", clientId)
          .eq("status", "open")
          .order("title", { ascending: true })
          .limit(50);

        if (searchQuery.trim()) {
          query = query.or(
            `title.ilike.%${searchQuery.trim()}%,organization_name.ilike.%${searchQuery.trim()}%`
          );
        }

        const { data, error } = await query;
        if (error) throw error;
        setDeals(data || []);
      } catch (error) {
        console.error("Error searching deals:", error);
        setDeals([]);
      } finally {
        setIsLoadingDeals(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, open, clientId]);

  // Link mutation
  const linkMutation = useMutation({
    mutationFn: async (dealPipedriveId: string | null) => {
      const { data, error } = await supabase.functions.invoke("calendar-booking", {
        body: {
          action: "link_meeting_deal",
          meetingId,
          dealPipedriveId,
        },
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      if (data.pipedrive_updated) {
        toast.success("Deal vinculado com sucesso!", {
          description: "Atividade atualizada no Pipedrive",
        });
      } else if (data.pipedrive_error) {
        toast.warning("Deal vinculado localmente", {
          description: "Falha ao atualizar no Pipedrive: " + data.pipedrive_error,
        });
      } else {
        toast.success("Deal vinculado com sucesso!");
      }
      notifyOrgEmailStatus(data.org_email_status);
      queryClient.invalidateQueries({ queryKey: ["meetings"] });
      onLinked();
      onOpenChange(false);
    },
    onError: (error) => {
      console.error("Error linking deal:", error);
      toast.error("Erro ao vincular deal");
    },
  });

  const handleLink = () => {
    linkMutation.mutate(selectedDealId);
  };

  const formatAmount = (amount: number | null, currency: string | null) => {
    if (!amount) return null;
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: currency || "BRL",
    }).format(amount);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-5 w-5" />
            Vincular Deal do Pipedrive
          </DialogTitle>
          <DialogDescription>
            Selecione um deal aberto para vincular a esta reunião.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4 overflow-hidden max-h-[400px]">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por título ou organização..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Deals list */}
          <div className="space-y-2 overflow-hidden flex flex-col">
            <Label>Deals Abertos</Label>
            {isLoadingDeals ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : deals.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-sm">
                {searchQuery
                  ? "Nenhum deal encontrado com essa busca"
                  : "Nenhum deal aberto disponível"}
              </div>
            ) : (
              <ScrollArea className="h-[240px] max-h-[240px] rounded-md border overflow-hidden">
                <div className="p-2 space-y-1">
                  {/* Option to unlink */}
                  <button
                    type="button"
                    onClick={() => setSelectedDealId(null)}
                    className={cn(
                      "w-full text-left px-3 py-2 rounded-md text-sm transition-colors",
                      selectedDealId === null
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-muted"
                    )}
                  >
                    <span className="text-muted-foreground italic">
                      Nenhum (remover vínculo)
                    </span>
                  </button>

                  {deals.map((deal) => (
                    <button
                      key={deal.id}
                      type="button"
                      onClick={() => setSelectedDealId(deal.pipedrive_id)}
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-md text-sm transition-colors",
                        selectedDealId === deal.pipedrive_id
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-muted"
                      )}
                    >
                      <div className="font-medium truncate">
                        {deal.title || deal.organization_name || "Deal sem título"}
                      </div>
                      {deal.organization_name && deal.title && (
                        <div
                          className={cn(
                            "text-xs truncate",
                            selectedDealId === deal.pipedrive_id
                              ? "text-primary-foreground/70"
                              : "text-muted-foreground"
                          )}
                        >
                          {deal.organization_name}
                        </div>
                      )}
                      {deal.amount != null && deal.amount > 0 && (
                        <div
                          className={cn(
                            "text-xs mt-0.5",
                            selectedDealId === deal.pipedrive_id
                              ? "text-primary-foreground/70"
                              : "text-muted-foreground"
                          )}
                        >
                          {formatAmount(deal.amount, deal.currency)}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleLink} disabled={linkMutation.isPending}>
            {linkMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Vinculando...
              </>
            ) : (
              "Vincular"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
