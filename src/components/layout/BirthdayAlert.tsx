// @ts-nocheck
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Cake, PartyPopper, Gift } from "lucide-react";
import { BirthdayConfetti } from "./BirthdayConfetti";

interface BirthdayPerson {
  id: string;
  full_name: string | null;
  email: string;
}

/**
 * Global, once-per-day birthday reminder.
 *
 * Looks at the `birthday` profile field (stored as DD/MM, day+month only — no
 * year) and, on a person's birthday, shows a modal to every logged-in user.
 * The birthday person sees a different, congratulatory message about their own
 * birthday. Handles multiple people sharing the same birthday, and only shows
 * once per calendar day per user (tracked in localStorage).
 */
export function BirthdayAlert() {
  const { user, profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<BirthdayPerson[]>([]);
  // Screen queue: optional "self" congrats screen, then a "others" screen.
  const [screens, setScreens] = useState<Array<"self" | "others">>([]);
  const [index, setIndex] = useState(0);

  // Today's date as DD/MM and as YYYY-MM-DD (the per-day localStorage marker).
  const { todayDDMM, todayKey } = useMemo(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    return {
      todayDDMM: `${dd}/${mm}`,
      todayKey: `${now.getFullYear()}-${mm}-${dd}`,
    };
  }, []);

  useEffect(() => {
    if (!user) return;

    const storageKey = `birthday-alert-seen-${user.id}`;
    // Already shown today for this user — skip.
    try {
      if (localStorage.getItem(storageKey) === todayKey) return;
    } catch {
      /* localStorage unavailable — fall through and just show in-memory. */
    }

    let cancelled = false;

    const run = async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, birthday, is_active")
          .eq("birthday", todayDDMM);

        // Column may not exist yet (migration not applied) — fail silently.
        if (error || !data || cancelled) return;

        // Drop deactivated users (is_active may arrive as boolean or string —
        // same handling as the rest of the app).
        const todays = (data as any[]).filter(
          (p) => p.is_active !== false && p.is_active !== "false",
        );
        if (todays.length === 0) return;

        const isSelfBirthday = todays.some((p) => p.id === user.id);
        const others = todays.filter((p) => p.id !== user.id);

        const queue: Array<"self" | "others"> = [];
        if (isSelfBirthday) queue.push("self");
        if (others.length > 0) queue.push("others");
        if (queue.length === 0) return;

        // NOTE: the "seen today" marker is written only when the user CLOSES
        // the dialog (handleNext), not here. Writing it before display burned
        // the whole day when a fast navigation unmounted AppLayout (and the
        // dialog with it) right after opening — the alert then never showed.

        setPeople(others);
        setScreens(queue);
        setIndex(0);
        setOpen(true);
      } catch {
        /* network/other error — stay silent, this is a non-critical reminder. */
      }
    };

    // Small defer so it doesn't compete with first paint after login.
    const timer = setTimeout(run, 1800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [user, todayDDMM, todayKey]);

  const handleNext = () => {
    if (index < screens.length - 1) {
      setIndex((i) => i + 1);
    } else {
      // Only now the alert counts as "seen today": the user actually closed
      // it. If navigation unmounts the dialog before this, it re-opens on the
      // next page instead of silently burning the whole day.
      try {
        if (user) localStorage.setItem(`birthday-alert-seen-${user.id}`, todayKey);
      } catch {
        /* ignore */
      }
      setOpen(false);
    }
  };

  if (!open || screens.length === 0) return null;

  const screen = screens[index];
  const selfName = profile?.full_name?.split(" ")[0] || "";

  const formatNames = (list: BirthdayPerson[]) => {
    const names = list.map((p) => p.full_name || p.email);
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} e ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
  };

  const isLast = index >= screens.length - 1;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleNext(); }}>
      {/* NÃO adicionar `relative` aqui: o tailwind-merge derruba o `fixed` do
          DialogContent e o modal renderiza fora da viewport (tela escura sem
          conteúdo). O confetti (absolute) já ancora no dialog, que tem
          transform/position próprios. */}
      <DialogContent className="sm:max-w-[440px] overflow-hidden">
        <BirthdayConfetti key={`${screen}-${index}`} />
        {screen === "self" ? (
          <>
            <DialogHeader>
              <div className="mx-auto h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center mb-2">
                <PartyPopper className="h-7 w-7 text-primary" />
              </div>
              <DialogTitle className="text-center text-xl">
                Feliz aniversário{selfName ? `, ${selfName}` : ""}! 🎉
              </DialogTitle>
              <DialogDescription className="text-center pt-1">
                Toda a equipe SalesOps deseja a você um dia incrível e um ano cheio
                de conquistas. Aproveite o seu dia! 🥳
              </DialogDescription>
            </DialogHeader>
          </>
        ) : (
          <>
            <DialogHeader>
              <div className="mx-auto h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center mb-2">
                <Cake className="h-7 w-7 text-primary" />
              </div>
              <DialogTitle className="text-center text-xl">
                {people.length > 1 ? "Aniversariantes de hoje! 🎂" : "Aniversário hoje! 🎂"}
              </DialogTitle>
              <DialogDescription className="text-center pt-1">
                Hoje é aniversário de{" "}
                <span className="font-semibold text-foreground">{formatNames(people)}</span>.
                Que tal mandar os parabéns? 🎁
              </DialogDescription>
            </DialogHeader>

            {people.length > 1 && (
              <div className="space-y-2 mt-2">
                {people.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 rounded-lg border px-3 py-2"
                  >
                    <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                      <Gift className="h-4 w-4 text-primary" />
                    </div>
                    <span className="font-medium">{p.full_name || p.email}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        <DialogFooter>
          <Button className="w-full" onClick={handleNext}>
            {isLast ? "Fechar" : "Continuar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
