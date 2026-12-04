import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Lightbulb, List } from "lucide-react";
import { SuggestionDialog } from "./SuggestionDialog";
import { SuggestionsList } from "./SuggestionsList";

export function SuggestionButton() {
  const { user, isOwner, roles } = useAuth();
  const [suggestionDialogOpen, setSuggestionDialogOpen] = useState(false);
  const [suggestionsListOpen, setSuggestionsListOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const isDeveloper = roles.includes('developer');
  const canManageSuggestions = isOwner || isDeveloper;

  useEffect(() => {
    if (user && roles.length > 0) {
      fetchPendingCount();
    }
  }, [user, canManageSuggestions, roles.length]);

  const fetchPendingCount = async () => {
    try {
      if (canManageSuggestions) {
        // Owner/Developer sees count of pending suggestions from ALL users
        const { count } = await supabase
          .from("suggestions")
          .select("*", { count: "exact", head: true })
          .eq("status", "pending");
        setPendingCount(count || 0);
      } else {
        // Regular users see count of their own pending suggestions
        const { count } = await supabase
          .from("suggestions")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user?.id)
          .eq("status", "pending");
        
        setPendingCount(count || 0);
      }
    } catch (error) {
      console.error("Error fetching pending count:", error);
    }
  };

  return (
    <>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="flex-1 justify-start gap-2 text-sidebar-foreground hover:bg-sidebar-accent"
          onClick={() => setSuggestionDialogOpen(true)}
        >
          <Lightbulb className="h-4 w-4" />
          <span className="text-sm">Sugerir</span>
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent relative"
          onClick={() => setSuggestionsListOpen(true)}
        >
          <List className="h-4 w-4" />
          {pendingCount > 0 && (
            <Badge 
              variant="destructive" 
              className="absolute -top-1 -right-1 h-4 w-4 p-0 flex items-center justify-center text-[10px]"
            >
              {pendingCount}
            </Badge>
          )}
        </Button>
      </div>

      <SuggestionDialog
        open={suggestionDialogOpen}
        onOpenChange={setSuggestionDialogOpen}
        onSubmitted={fetchPendingCount}
      />

      <SuggestionsList
        open={suggestionsListOpen}
        onOpenChange={(open) => {
          setSuggestionsListOpen(open);
          if (!open) fetchPendingCount();
        }}
      />
    </>
  );
}
