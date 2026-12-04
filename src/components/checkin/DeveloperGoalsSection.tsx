// Métricas do developer — escolha de catálogo, auto-serviço.
//
// O dev não batiza nada: liga as métricas que fazem sentido para ele e,
// opcionalmente, define um alvo. O número vem calculado, somando as 4 contas
// (ver src/lib/devMetricSources.ts). A lista é dele — o gestor não precisa
// configurar (RLS "Developers manage own metrics").
//
// Alvo em branco = acompanhamento: mostra o número e não cobra explicação no
// check-out. É o caso do no-show, que ninguém tem meta de atingir.

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Gauge, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  DEV_METRIC_SOURCES,
  type DevMetricSource,
  deactivateDevMetrics,
  loadDevMetrics,
  saveDevMetrics,
} from "@/lib/devMetricSources";

interface RowState {
  /** id da linha em developer_metrics quando já está ativa. */
  id?: string;
  enabled: boolean;
  daily_target: number | null;
}

interface Props {
  memberId: string;
}

export function DeveloperGoalsSection({ memberId }: Props) {
  const [rows, setRows] = useState<Record<DevMetricSource, RowState>>(() =>
    Object.fromEntries(
      DEV_METRIC_SOURCES.map((s) => [s.value, { enabled: false, daily_target: null }]),
    ) as Record<DevMetricSource, RowState>,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      try {
        const saved = await loadDevMetrics(memberId);
        if (cancelled) return;
        const next = Object.fromEntries(
          DEV_METRIC_SOURCES.map((s) => [s.value, { enabled: false, daily_target: null }]),
        ) as Record<DevMetricSource, RowState>;
        for (const m of saved) {
          next[m.metric_source] = { id: m.id, enabled: true, daily_target: m.daily_target };
        }
        setRows(next);
      } catch (error) {
        if (cancelled) return;
        console.error("Erro ao carregar métricas do developer:", error);
        toast.error("Não foi possível carregar as métricas.");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  const update = (source: DevMetricSource, patch: Partial<RowState>) => {
    setRows((prev) => ({ ...prev, [source]: { ...prev[source], ...patch } }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const enabled = DEV_METRIC_SOURCES.filter((s) => rows[s.value].enabled);
      const disabledIds = DEV_METRIC_SOURCES.filter(
        (s) => !rows[s.value].enabled && rows[s.value].id,
      ).map((s) => rows[s.value].id!);

      await deactivateDevMetrics(disabledIds);
      await saveDevMetrics(
        memberId,
        enabled.map((s) => ({
          id: rows[s.value].id,
          metric_source: s.value,
          daily_target: rows[s.value].daily_target,
        })),
      );

      // Relê para capturar os ids das linhas recém-criadas — sem isso, salvar
      // duas vezes seguidas tentaria inserir de novo e bateria no UNIQUE.
      const saved = await loadDevMetrics(memberId);
      const next = Object.fromEntries(
        DEV_METRIC_SOURCES.map((s) => [s.value, { enabled: false, daily_target: null }]),
      ) as Record<DevMetricSource, RowState>;
      for (const m of saved) {
        next[m.metric_source] = { id: m.id, enabled: true, daily_target: m.daily_target };
      }
      setRows(next);

      toast.success("Métricas salvas.");
    } catch (e) {
      console.error("Erro ao salvar métricas do developer:", e);
      toast.error("Erro ao salvar as métricas.");
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Carregando métricas...
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-0.5">
        <h4 className="flex items-center gap-2 text-sm font-semibold">
          <Gauge className="h-4 w-4 text-primary" />
          Minhas métricas
        </h4>
        <p className="text-xs text-muted-foreground">
          Ligue o que você acompanha. São números declarados pelo time no check-out,
          somando as 4 contas. A meta de cada dia você define no check-in da manhã —
          o valor aqui é só o padrão sugerido.
        </p>
      </div>

      <div className="space-y-2">
        {DEV_METRIC_SOURCES.map((s) => {
          const row = rows[s.value];
          return (
            <div
              key={s.value}
              className={`rounded-md border p-2 transition-colors ${
                row.enabled ? "bg-muted/40" : "bg-transparent"
              }`}
            >
              <div className="flex items-start gap-2">
                <Checkbox
                  id={`metric-${s.value}`}
                  checked={row.enabled}
                  onCheckedChange={(checked) => update(s.value, { enabled: checked === true })}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <Label htmlFor={`metric-${s.value}`} className="cursor-pointer text-sm font-medium">
                    {s.label}
                  </Label>
                  <p className="mt-0.5 text-xs text-muted-foreground">{s.help}</p>
                </div>
                {row.enabled && (
                  <div className="shrink-0 space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Meta padrão</Label>
                    <Input
                      type="number"
                      min={0}
                      value={row.daily_target ?? ""}
                      onChange={(e) =>
                        update(s.value, {
                          daily_target: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="sem alvo"
                      className="h-8 w-[7.5rem] bg-background text-xs"
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <Button size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
          Salvar métricas
        </Button>
      </div>
    </div>
  );
}
