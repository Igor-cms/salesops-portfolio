import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ChevronRight, TrendingUp, TrendingDown, Users } from 'lucide-react';
import { useClientDRE, type ClientDRELine } from '@/hooks/useClientDRE';

const MONTHS = [
  { value: '01', label: 'Janeiro' }, { value: '02', label: 'Fevereiro' },
  { value: '03', label: 'Março' }, { value: '04', label: 'Abril' },
  { value: '05', label: 'Maio' }, { value: '06', label: 'Junho' },
  { value: '07', label: 'Julho' }, { value: '08', label: 'Agosto' },
  { value: '09', label: 'Setembro' }, { value: '10', label: 'Outubro' },
  { value: '11', label: 'Novembro' }, { value: '12', label: 'Dezembro' },
];

const fmt = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

function ResultCell({ value }: { value: number }) {
  return (
    <span className={`font-mono ${value >= 0 ? 'text-primary' : 'text-destructive'}`}>
      {value < 0 ? `(${fmt(Math.abs(value))})` : fmt(value)}
    </span>
  );
}

function ClientRow({ line, isOverhead = false }: { line: ClientDRELine; isOverhead?: boolean }) {
  const [open, setOpen] = useState(false);
  const hasPeople = line.people.length > 0;

  return (
    <>
      <TableRow className={isOverhead ? 'bg-muted/40' : undefined}>
        <TableCell className="font-medium">
          <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger
              disabled={!hasPeople}
              className="flex items-center gap-2 text-left disabled:cursor-default"
            >
              {hasPeople && (
                <ChevronRight className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} />
              )}
              <span className={isOverhead ? 'text-muted-foreground' : ''}>{line.clientName}</span>
            </CollapsibleTrigger>
          </Collapsible>
        </TableCell>
        <TableCell className="text-right font-mono">{fmt(line.revenue)}</TableCell>
        <TableCell className="text-right font-mono text-muted-foreground">{fmt(line.personnelCost)}</TableCell>
        <TableCell className="text-right font-mono text-muted-foreground">{fmt(line.commissions)}</TableCell>
        <TableCell className="text-right font-mono text-muted-foreground">{fmt(line.taxes)}</TableCell>
        <TableCell className="text-right font-mono text-muted-foreground">{fmt(line.directExpenses)}</TableCell>
        <TableCell className="text-right"><ResultCell value={line.result} /></TableCell>
        <TableCell className="text-right">
          {line.revenue > 0 ? (
            <Badge variant="outline" className={line.result >= 0 ? 'border-primary text-primary' : 'border-destructive text-destructive'}>
              {line.margin.toFixed(0)}%
            </Badge>
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </TableCell>
      </TableRow>
      {hasPeople && open && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={8} className="py-2">
            <div className="pl-6 space-y-1">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                <Users className="h-3 w-3" /> Pessoas alocadas
              </p>
              {line.people.map((p) => (
                <div key={p.userId} className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{p.userName} · {p.percent.toFixed(0)}%</span>
                  <span className="font-mono text-muted-foreground">{fmt(p.cost)}</span>
                </div>
              ))}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

export function ClientDRETab() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear().toString());
  const [month, setMonth] = useState((now.getMonth() + 1).toString().padStart(2, '0'));
  const years = Array.from({ length: 5 }, (_, i) => (now.getFullYear() - 2 + i).toString());

  const { data, loading } = useClientDRE(month, year);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>DRE por Cliente</CardTitle>
              <CardDescription>
                Cada cliente como uma unidade de negócio — receita menos custo de serviço (pessoal alocado, comissões e impostos já descontados).
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Select value={month} onValueChange={setMonth}>
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MONTHS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {years.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
      </Card>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : !data ? (
        <Card><CardContent className="py-12 text-center text-muted-foreground">Sem dados para o período.</CardContent></Card>
      ) : (
        <>
          {/* Cartões da empresa */}
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Receita Total</CardTitle></CardHeader>
              <CardContent><div className="text-2xl font-bold text-primary">{fmt(data.company.revenue)}</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Custo Total</CardTitle></CardHeader>
              <CardContent><div className="text-2xl font-bold text-destructive">{fmt(data.company.totalCost)}</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Resultado</CardTitle></CardHeader>
              <CardContent>
                <div className={`text-2xl font-bold ${data.company.result >= 0 ? 'text-primary' : 'text-destructive'}`}>{fmt(data.company.result)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Margem</CardTitle></CardHeader>
              <CardContent>
                <div className="flex items-center gap-1">
                  {data.company.result >= 0 ? <TrendingUp className="h-5 w-5 text-primary" /> : <TrendingDown className="h-5 w-5 text-destructive" />}
                  <span className={`text-2xl font-bold ${data.company.result >= 0 ? 'text-primary' : 'text-destructive'}`}>{data.company.margin.toFixed(1)}%</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Tabela business unit */}
          <Card>
            <CardContent className="pt-6 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead className="text-right">Receita</TableHead>
                    <TableHead className="text-right">Pessoal</TableHead>
                    <TableHead className="text-right">Comissões</TableHead>
                    <TableHead className="text-right">Impostos</TableHead>
                    <TableHead className="text-right">Desp. diretas</TableHead>
                    <TableHead className="text-right">Resultado</TableHead>
                    <TableHead className="text-right">Margem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.clients.map((line) => (
                    <ClientRow key={line.clientId} line={line} />
                  ))}
                  {(data.overhead.totalCost !== 0 || data.overhead.revenue !== 0) && (
                    <ClientRow line={data.overhead} isOverhead />
                  )}
                  {/* Total empresa */}
                  <TableRow className="border-t-2 font-bold">
                    <TableCell>Total empresa</TableCell>
                    <TableCell className="text-right font-mono">{fmt(data.company.revenue)}</TableCell>
                    <TableCell colSpan={4} />
                    <TableCell className="text-right"><ResultCell value={data.company.result} /></TableCell>
                    <TableCell className="text-right">
                      <Badge variant={data.company.result >= 0 ? 'outline' : 'destructive'} className={data.company.result >= 0 ? 'border-primary text-primary' : ''}>
                        {data.company.margin.toFixed(0)}%
                      </Badge>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
              <p className="text-xs text-muted-foreground mt-4">
                O bucket "{data.overhead.clientName}" reúne custos não atribuíveis a um cliente (parte não-alocada da folha, despesas sem cliente e impostos gerais). O lucro real da empresa = soma dos clientes − overhead.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
