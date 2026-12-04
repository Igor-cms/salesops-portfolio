import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarIcon, Download, Loader2, CheckCircle, Link, Unlink, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface SalesRep {
  id: string;
  full_name: string;
  email: string;
  is_calendar_connected: boolean;
}

interface Client {
  id: string;
  name: string;
}

interface ClientCalendar {
  id: string;
  name: string;
  email: string | null;
  isConnected: boolean;
  isExpired: boolean;
}

interface CalendarImportBody {
  action: 'import_calendar_history';
  clientId: string;
  startDate: string;
  endDate: string;
  calendarSource: 'rep' | 'client';
  scheduledByUserId?: string;
  calendarClientId?: string;
}

interface CalendarImportResult {
  imported: number;
  importedIds: string[];
  totalEventsFound: number;
  uniqueCompaniesFound: number;
  skippedExisting: number;
  conflicts?: Array<{
    companyName: string;
    companyEmail: string | null;
    newClientId: string;
    newClientName: string;
    existingAssignments: Array<{
      id: string;
      clientId: string;
      clientName: string;
      scheduledByUserId: string;
    }>;
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCalendarImportResult(value: unknown): value is CalendarImportResult {
  if (!isRecord(value)) return false;
  return (
    typeof value.imported === 'number' &&
    Array.isArray(value.importedIds) &&
    value.importedIds.every(id => typeof id === 'string') &&
    typeof value.totalEventsFound === 'number' &&
    typeof value.uniqueCompaniesFound === 'number' &&
    typeof value.skippedExisting === 'number'
  );
}

interface CalendarHistoryImportProps {
  salesReps: SalesRep[];
  clients: Client[];
  onImportComplete: () => void;
}

export function CalendarHistoryImport({ salesReps, clients, onImportComplete }: CalendarHistoryImportProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [clientCalendars, setClientCalendars] = useState<ClientCalendar[]>([]);
  const [importResult, setImportResult] = useState<{
    imported: number;
    importedIds: string[];
    totalEventsFound: number;
    uniqueCompaniesFound: number;
    skippedExisting: number;
    conflicts?: Array<{
      companyName: string;
      companyEmail: string | null;
      newClientId: string;
      newClientName: string;
      existingAssignments: Array<{
        id: string;
        clientId: string;
        clientName: string;
        scheduledByUserId: string;
      }>;
    }>;
  } | null>(null);

  // Form state
  const [calendarSource, setCalendarSource] = useState<"rep" | "client">("rep");
  const [selectedScheduler, setSelectedScheduler] = useState("");
  const [selectedCalendarClient, setSelectedCalendarClient] = useState("");
  const [selectedTargetClient, setSelectedTargetClient] = useState("");
  const [suggestedRepId, setSuggestedRepId] = useState("");
  const [startDate, setStartDate] = useState<Date>();
  const [endDate, setEndDate] = useState<Date>();

  // Bulk edit state
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [bulkRepId, setBulkRepId] = useState("");

  const connectedReps = salesReps.filter(r => r.is_calendar_connected);

  useEffect(() => {
    if (isOpen) {
      fetchClientCalendars();
    }
  }, [isOpen]);

  const fetchClientCalendars = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: { action: 'get_client_calendars' }
      });
      if (error) throw error;
      setClientCalendars(data?.clientCalendars || []);
    } catch (error) {
      console.error('Error fetching client calendars:', error);
    }
  };

  const handleConnectClientCalendar = async () => {
    if (!selectedCalendarClient) {
      toast.error("Selecione um cliente primeiro");
      return;
    }

    setIsConnecting(true);
    
    try {
      // Use the google-calendar-oauth edge function to get auth URL
      const { data, error } = await supabase.functions.invoke('google-calendar-oauth', {
        body: { 
          action: 'initiate_client_auth',
          client_id: selectedCalendarClient,
          redirect_url: `${window.location.origin}/team`
        }
      });

      if (error) throw error;

      if (data?.auth_url) {
        window.location.href = data.auth_url;
      } else {
        throw new Error('No auth URL returned');
      }
    } catch (error) {
      console.error('Error initiating client calendar auth:', error);
      toast.error("Erro ao iniciar conexão com calendário");
      setIsConnecting(false);
    }
  };

  const handleDisconnectClientCalendar = async () => {
    if (!selectedCalendarClient) return;
    
    try {
      const { error } = await supabase.functions.invoke('calendar-booking', {
        body: { action: 'disconnect_client_calendar', clientId: selectedCalendarClient }
      });
      if (error) throw error;
      
      toast.success("Calendário desconectado");
      fetchClientCalendars();
    } catch (error) {
      console.error('Error disconnecting calendar:', error);
      toast.error("Erro ao desconectar calendário");
    }
  };

  const handleImport = async () => {
    if (!selectedTargetClient || !startDate || !endDate) {
      toast.error("Preencha todos os campos obrigatórios");
      return;
    }

    if (calendarSource === "rep" && !selectedScheduler) {
      toast.error("Selecione um representante");
      return;
    }

    if (calendarSource === "client" && !selectedCalendarClient) {
      toast.error("Selecione um cliente com calendário");
      return;
    }

    if (startDate > endDate) {
      toast.error("Data inicial deve ser anterior à data final");
      return;
    }

    setIsImporting(true);
    setImportResult(null);

    try {
      const body: CalendarImportBody = {
        action: 'import_calendar_history',
        clientId: selectedTargetClient,
        startDate: format(startDate, 'yyyy-MM-dd'),
        endDate: format(endDate, 'yyyy-MM-dd'),
        calendarSource,
      };

      if (calendarSource === "rep") {
        body.scheduledByUserId = selectedScheduler;
      } else {
        body.calendarClientId = selectedCalendarClient;
        // Use suggested rep for assignments if provided
        if (suggestedRepId) {
          body.scheduledByUserId = suggestedRepId;
        }
      }

      const { data, error } = await supabase.functions.invoke('calendar-booking', { body });

      if (error) throw error;

      const response: unknown = data;
      if (isRecord(response) && typeof response.error === 'string') {
        toast.error(response.error);
        return;
      }

      if (!isCalendarImportResult(response)) {
        throw new Error('Resposta inesperada ao importar o histórico');
      }

      setImportResult(response);
      toast.success(`${response.imported} empresas importadas com sucesso`);
      onImportComplete();
    } catch (error) {
      console.error('Error importing calendar history:', error);
      toast.error("Erro ao importar histórico");
    } finally {
      setIsImporting(false);
    }
  };

  const handleBulkUpdate = async () => {
    if (!importResult?.importedIds?.length || !bulkRepId) {
      toast.error("Selecione um representante para atualizar");
      return;
    }

    setIsBulkUpdating(true);
    try {
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: {
          action: 'bulk_update_rep_assignments',
          assignmentIds: importResult.importedIds,
          newScheduledByUserId: bulkRepId
        }
      });

      if (error) throw error;

      toast.success(`${data.updated} atribuições atualizadas`);
      onImportComplete();
      setIsOpen(false);
    } catch (error) {
      console.error('Error bulk updating:', error);
      toast.error("Erro ao atualizar atribuições");
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const resetForm = () => {
    setCalendarSource("rep");
    setSelectedScheduler("");
    setSelectedCalendarClient("");
    setSelectedTargetClient("");
    setSuggestedRepId("");
    setStartDate(undefined);
    setEndDate(undefined);
    setImportResult(null);
    setBulkRepId("");
  };

  const selectedClientCalendar = clientCalendars.find(c => c.id === selectedCalendarClient);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => {
      setIsOpen(open);
      if (!open) resetForm();
    }}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Download className="h-4 w-4 mr-2" />
          Importar do Calendar
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[550px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar Histórico do Google Calendar</DialogTitle>
          <DialogDescription>
            Importe reuniões passadas para criar automaticamente as atribuições rep x empresa
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-4">
          {importResult ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-green-600">
                <CheckCircle className="h-5 w-5" />
                <span className="font-medium">Importação concluída!</span>
              </div>
              
              <div className="bg-muted rounded-lg p-4 space-y-2 text-sm">
                <p><strong>Eventos encontrados:</strong> {importResult.totalEventsFound}</p>
                <p><strong>Empresas únicas:</strong> {importResult.uniqueCompaniesFound}</p>
                <p><strong>Novas importadas:</strong> {importResult.imported}</p>
                <p><strong>Já existentes neste cliente:</strong> {importResult.skippedExisting}</p>
              </div>

              {/* Conflicts Section */}
              {importResult.conflicts && importResult.conflicts.length > 0 && (
                <div className="border border-yellow-500/50 bg-yellow-500/10 rounded-lg p-4 space-y-3">
                  <div className="flex items-center gap-2 text-yellow-600">
                    <AlertTriangle className="h-5 w-5" />
                    <span className="font-medium">
                      {importResult.conflicts.length} empresa(s) com relacionamentos em outros clientes
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    O mesmo representante já atende estas empresas para outros clientes. 
                    Você pode editar o representante na lista de atribuições se necessário.
                  </p>
                  <div className="max-h-[150px] overflow-y-auto space-y-2">
                    {importResult.conflicts.map((conflict, idx) => (
                      <div key={idx} className="text-sm bg-background/50 rounded p-2">
                        <p className="font-medium">{conflict.companyName}</p>
                        <p className="text-xs text-muted-foreground">
                          Também atribuída em: {conflict.existingAssignments.map(a => a.clientName).join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {importResult.imported > 0 && (
                <div className="border rounded-lg p-4 space-y-3">
                  <Label className="font-medium">Editar Representante em Massa</Label>
                  <p className="text-xs text-muted-foreground">
                    Altere o representante das {importResult.imported} empresas importadas
                  </p>
                  <Select value={bulkRepId} onValueChange={setBulkRepId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione novo representante..." />
                    </SelectTrigger>
                    <SelectContent>
                      {salesReps.map(rep => (
                        <SelectItem key={rep.id} value={rep.id}>
                          {rep.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button 
                    onClick={handleBulkUpdate} 
                    disabled={!bulkRepId || isBulkUpdating}
                    variant="secondary"
                    className="w-full"
                  >
                    {isBulkUpdating ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Atualizando...
                      </>
                    ) : (
                      "Atualizar Representante"
                    )}
                  </Button>
                </div>
              )}

              <Button onClick={() => setIsOpen(false)} className="w-full">
                Fechar
              </Button>
            </div>
          ) : (
            <>
              {/* Calendar Source Selection */}
              <div className="space-y-3">
                <Label className="font-medium">Fonte do Calendário</Label>
                <RadioGroup value={calendarSource} onValueChange={(v) => setCalendarSource(v as "rep" | "client")}>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="rep" id="source-rep" />
                    <Label htmlFor="source-rep" className="cursor-pointer">
                      Calendário de um Representante
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="client" id="source-client" />
                    <Label htmlFor="source-client" className="cursor-pointer">
                      Calendário de um Cliente (Roastery)
                    </Label>
                  </div>
                </RadioGroup>
              </div>

              {calendarSource === "rep" ? (
                <div className="space-y-2">
                  <Label>Representante (com Calendar conectado) *</Label>
                  <Select value={selectedScheduler} onValueChange={setSelectedScheduler}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      {connectedReps.length === 0 ? (
                        <SelectItem value="none" disabled>
                          Nenhum rep com calendar conectado
                        </SelectItem>
                      ) : (
                        connectedReps.map(rep => (
                          <SelectItem key={rep.id} value={rep.id}>
                            {rep.full_name}
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label>Cliente (Roastery) com Calendário *</Label>
                    <Select value={selectedCalendarClient} onValueChange={setSelectedCalendarClient}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {clients.map(client => {
                          const cal = clientCalendars.find(c => c.id === client.id);
                          return (
                            <SelectItem key={client.id} value={client.id}>
                              {client.name} {cal?.isConnected ? `(${cal.email})` : '(não conectado)'}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                  </div>

                  {selectedCalendarClient && (
                    <div className="flex items-center gap-2">
                      {selectedClientCalendar?.isConnected ? (
                        <>
                          <span className="text-sm text-green-600 flex items-center gap-1">
                            <CheckCircle className="h-4 w-4" />
                            Conectado: {selectedClientCalendar.email}
                          </span>
                          <Button 
                            variant="ghost" 
                            size="sm" 
                            onClick={handleDisconnectClientCalendar}
                          >
                            <Unlink className="h-4 w-4 mr-1" />
                            Desconectar
                          </Button>
                        </>
                      ) : (
                        <Button 
                          variant="outline" 
                          size="sm" 
                          onClick={handleConnectClientCalendar}
                          disabled={isConnecting}
                        >
                          <Link className="h-4 w-4 mr-1" />
                          Conectar Calendário
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label>Representante Sugerido (opcional)</Label>
                    <Select value={suggestedRepId} onValueChange={(val) => setSuggestedRepId(val === "none" ? "" : val)}>
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Sem representante (editar depois)</SelectItem>
                        {salesReps.map(rep => (
                          <SelectItem key={rep.id} value={rep.id}>
                            {rep.full_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Você poderá editar em massa após a importação
                    </p>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Cliente de Destino (atribuir reuniões) *</Label>
                <Select value={selectedTargetClient} onValueChange={setSelectedTargetClient}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map(client => (
                      <SelectItem key={client.id} value={client.id}>
                        {client.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Todas as reuniões importadas serão atribuídas a este cliente
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Data Inicial *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !startDate && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {startDate ? format(startDate, "dd/MM/yyyy", { locale: ptBR }) : "Selecione..."}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={startDate}
                        onSelect={setStartDate}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-2">
                  <Label>Data Final *</Label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full justify-start text-left font-normal",
                          !endDate && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {endDate ? format(endDate, "dd/MM/yyyy", { locale: ptBR }) : "Selecione..."}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={endDate}
                        onSelect={setEndDate}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <Button 
                onClick={handleImport} 
                className="w-full"
                disabled={
                  isImporting || 
                  !selectedTargetClient || 
                  !startDate || 
                  !endDate ||
                  (calendarSource === "rep" && !selectedScheduler) ||
                  (calendarSource === "client" && (!selectedCalendarClient || !selectedClientCalendar?.isConnected))
                }
              >
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Importando...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 mr-2" />
                    Importar Reuniões
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}