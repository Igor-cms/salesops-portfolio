import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { 
  Coffee, Search, Loader2, User, Briefcase, Mail, 
  Pencil, Trash2, ArrowUpDown, Calendar
} from "lucide-react";
import { CalendarHistoryImport } from "./CalendarHistoryImport";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

interface CompanyAssignment {
  id: string;
  clientId: string;
  clientName: string;
  repId: string;
  repName: string;
  createdAt: string;
  updatedAt: string | null;
  source: string;
  companyName: string;
  companyEmail: string | null;
  meetingCount?: number | null;
}

interface AggregatedCompany {
  companyName: string;
  companyEmail: string | null;
  assignments: CompanyAssignment[];
  latestUpdatedAt: string;
  totalMeetings: number;
}

interface AggregatedCompanyResponse {
  companyName: string;
  companyEmail: string | null;
  assignments: CompanyAssignment[];
  totalMeetings?: number | null;
}

interface Client {
  id: string;
  name: string;
}

interface SalesRep {
  id: string;
  full_name: string;
  email?: string;
  is_calendar_connected?: boolean;
}

interface AggregatedCompanyViewProps {
  clients: Client[];
  salesReps: SalesRep[];
  onDataChange?: () => void;
  onCompaniesLoad?: (count: number) => void;
}

type SortOption = "recent" | "oldest" | "name";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function isCompanyAssignment(value: unknown): value is CompanyAssignment {
  const assignment = asRecord(value);
  return !!assignment &&
    typeof assignment.id === "string" &&
    typeof assignment.clientId === "string" &&
    typeof assignment.clientName === "string" &&
    typeof assignment.repId === "string" &&
    typeof assignment.repName === "string" &&
    typeof assignment.createdAt === "string" &&
    (typeof assignment.updatedAt === "string" || assignment.updatedAt === null) &&
    typeof assignment.source === "string" &&
    typeof assignment.companyName === "string" &&
    (typeof assignment.companyEmail === "string" || assignment.companyEmail === null) &&
    (assignment.meetingCount === undefined ||
      typeof assignment.meetingCount === "number" ||
      assignment.meetingCount === null);
}

function isAggregatedCompany(value: unknown): value is AggregatedCompanyResponse {
  const company = asRecord(value);
  return !!company &&
    typeof company.companyName === "string" &&
    (typeof company.companyEmail === "string" || company.companyEmail === null) &&
    Array.isArray(company.assignments) &&
    company.assignments.every(isCompanyAssignment) &&
    (company.totalMeetings === undefined ||
      typeof company.totalMeetings === "number" ||
      company.totalMeetings === null);
}

export function AggregatedCompanyView({ clients, salesReps, onDataChange, onCompaniesLoad }: AggregatedCompanyViewProps) {
  const [companies, setCompanies] = useState<AggregatedCompany[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  
  // Filters
  const [filterClient, setFilterClient] = useState<string>("all");
  const [filterRep, setFilterRep] = useState<string>("all");
  const [searchCompany, setSearchCompany] = useState("");
  const [onlyMultiClient, setOnlyMultiClient] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;
  
  // Edit dialog
  const [editingAssignment, setEditingAssignment] = useState<CompanyAssignment | null>(null);
  const [editRepId, setEditRepId] = useState<string>("");
  const [editClientId, setEditClientId] = useState<string>("");
  const [editCompanyName, setEditCompanyName] = useState<string>("");
  const [editCompanyEmail, setEditCompanyEmail] = useState<string>("");
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('calendar-booking', {
        body: { action: 'get_aggregated_companies' }
      });

      if (error) throw error;
      
      // Process data to include latestUpdatedAt and meeting counts
      const response: unknown = data;
      const responseData = asRecord(response);
      const rawCompanies = Array.isArray(responseData?.companies)
        ? responseData.companies as unknown[]
        : [];
      const processedCompanies: AggregatedCompany[] = rawCompanies.filter(isAggregatedCompany).map(company => {
        const latestUpdatedAt = company.assignments.reduce((latest, a) => {
          const aDate = a.updatedAt || a.createdAt;
          return aDate > latest ? aDate : latest;
        }, company.assignments[0]?.createdAt || new Date().toISOString());
        
        return {
          ...company,
          latestUpdatedAt,
          totalMeetings: company.totalMeetings || 0
        };
      });
      
      setCompanies(processedCompanies);
      onCompaniesLoad?.(processedCompanies.length);
    } catch (error) {
      console.error('Error fetching aggregated companies:', error);
      toast.error("Erro ao carregar dados");
    } finally {
      setIsLoading(false);
    }
  };

  // Flatten assignments for stats
  const allAssignments = useMemo(() => {
    const assignments: CompanyAssignment[] = [];
    companies.forEach(company => {
      company.assignments.forEach(a => {
        assignments.push({
          ...a,
          companyName: company.companyName,
          companyEmail: company.companyEmail
        });
      });
    });
    return assignments;
  }, [companies]);

  // Filter and sort companies
  const filteredCompanies = useMemo(() => {
    const result = companies.filter(company => {
      if (searchCompany && !company.companyName.toLowerCase().includes(searchCompany.toLowerCase())) {
        return false;
      }
      if (filterClient !== "all" && !company.assignments.some(a => a.clientId === filterClient)) {
        return false;
      }
      if (filterRep !== "all" && !company.assignments.some(a => a.repId === filterRep)) {
        return false;
      }
      if (onlyMultiClient) {
        const uniqueClients = new Set(company.assignments.map(a => a.clientId));
        if (uniqueClients.size <= 1) return false;
      }
      return true;
    });

    // Sort
    result.sort((a, b) => {
      switch (sortBy) {
        case "recent":
          return new Date(b.latestUpdatedAt).getTime() - new Date(a.latestUpdatedAt).getTime();
        case "oldest":
          return new Date(a.latestUpdatedAt).getTime() - new Date(b.latestUpdatedAt).getTime();
        case "name":
          return a.companyName.localeCompare(b.companyName);
        default:
          return 0;
      }
    });

    return result;
  }, [companies, searchCompany, filterClient, filterRep, onlyMultiClient, sortBy]);

  // Paginated companies
  const paginatedCompanies = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredCompanies.slice(startIndex, endIndex);
  }, [filteredCompanies, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(filteredCompanies.length / itemsPerPage);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchCompany, filterClient, filterRep, onlyMultiClient, sortBy]);

  // Stats
  const totalCompanies = companies.length;
  const multiClientCompanies = companies.filter(c => {
    const uniqueClients = new Set(c.assignments.map(a => a.clientId));
    return uniqueClients.size > 1;
  }).length;

  const openEditDialog = (assignment: CompanyAssignment) => {
    setEditingAssignment(assignment);
    setEditRepId(assignment.repId);
    setEditClientId(assignment.clientId);
    setEditCompanyName(assignment.companyName);
    setEditCompanyEmail(assignment.companyEmail || "");
    setIsEditDialogOpen(true);
  };

  const handleEdit = async () => {
    if (!editingAssignment) return;
    setIsSubmitting(true);
    try {
      const { error } = await supabase.functions.invoke('calendar-booking', {
        body: { 
          action: 'update_rep_assignment',
          assignmentId: editingAssignment.id,
          scheduledByUserId: editRepId,
          clientId: editClientId,
          companyName: editCompanyName.trim(),
          companyEmail: editCompanyEmail.trim() || null
        }
      });

      if (error) throw error;
      toast.success("Atribuição atualizada");
      setIsEditDialogOpen(false);
      setEditingAssignment(null);
      fetchData();
      onDataChange?.();
    } catch (error) {
      console.error('Error updating assignment:', error);
      toast.error("Erro ao atualizar");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.functions.invoke('calendar-booking', {
        body: { action: 'delete_rep_assignment', assignmentId: id }
      });

      if (error) throw error;
      toast.success("Atribuição removida");
      fetchData();
      onDataChange?.();
    } catch (error) {
      console.error('Error deleting assignment:', error);
      toast.error("Erro ao remover");
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Coffee className="h-5 w-5" />
              Visão por Empresa
            </CardTitle>
            <CardDescription>
              Veja quais clientes e representantes têm contato com cada empresa
            </CardDescription>
          </div>
          <CalendarHistoryImport
            salesReps={salesReps.map(r => ({
              id: r.id,
              full_name: r.full_name,
              email: r.email || '',
              is_calendar_connected: r.is_calendar_connected || false
            }))}
            clients={clients}
            onImportComplete={fetchData}
          />
        </div>
      </CardHeader>
      <CardContent>
        {/* Stats */}
        <div className="flex gap-4 mb-4">
          <div className="bg-muted rounded-lg px-4 py-2">
            <p className="text-xs text-muted-foreground">Total Empresas</p>
            <p className="text-xl font-bold">{totalCompanies}</p>
          </div>
          <div className="bg-muted rounded-lg px-4 py-2">
            <p className="text-xs text-muted-foreground">Multi-Cliente</p>
            <p className="text-xl font-bold">{multiClientCompanies}</p>
          </div>
          <div className="bg-muted rounded-lg px-4 py-2">
            <p className="text-xs text-muted-foreground">Total Atribuições</p>
            <p className="text-xl font-bold">{allAssignments.length}</p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchCompany}
              onChange={(e) => setSearchCompany(e.target.value)}
              placeholder="Buscar empresa..."
              className="pl-8 h-8 text-foreground"
            />
          </div>
          
          <div className="flex items-center gap-2">
            <Briefcase className="h-4 w-4 text-muted-foreground" />
            <Select value={filterClient} onValueChange={setFilterClient}>
              <SelectTrigger className="w-[180px] h-8">
                <SelectValue placeholder="Filtrar por cliente" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os clientes</SelectItem>
                {clients.map(client => (
                  <SelectItem key={client.id} value={client.id}>
                    {client.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-muted-foreground" />
            <Select value={filterRep} onValueChange={setFilterRep}>
              <SelectTrigger className="w-[180px] h-8">
                <SelectValue placeholder="Filtrar por rep" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os reps</SelectItem>
                {salesReps.map(rep => (
                  <SelectItem key={rep.id} value={rep.id}>
                    {rep.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
              <SelectTrigger className="w-[150px] h-8">
                <SelectValue placeholder="Ordenar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recent">Mais recente</SelectItem>
                <SelectItem value="oldest">Mais antigo</SelectItem>
                <SelectItem value="name">Nome A-Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Multi-client filter */}
        <div className="flex items-center space-x-2 mb-4">
          <Checkbox
            id="multi-client"
            checked={onlyMultiClient}
            onCheckedChange={(checked) => setOnlyMultiClient(checked === true)}
          />
          <label
            htmlFor="multi-client"
            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
          >
            Mostrar apenas empresas multi-cliente
          </label>
        </div>

        {/* Cards View */}
        {filteredCompanies.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            {companies.length === 0 ? (
              <p>Nenhuma empresa encontrada. Importe do Calendar ou adicione manualmente.</p>
            ) : (
              <p>Nenhuma empresa encontrada com os filtros aplicados.</p>
            )}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {paginatedCompanies.map((company, idx) => {
              const uniqueClients = [...new Set(company.assignments.map(a => a.clientId))];
              const isMultiClient = uniqueClients.length > 1;
              
              return (
                <div
                  key={idx}
                  className={`rounded-lg border p-4 ${isMultiClient ? 'border-primary/50 bg-primary/5' : ''}`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div>
                      <h4 className="font-medium capitalize">{company.companyName}</h4>
                      {company.companyEmail && (
                        <p className="text-xs text-muted-foreground flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {company.companyEmail}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {company.totalMeetings > 0 && (
                        <Badge variant="outline" className="text-xs gap-1">
                          <Calendar className="h-3 w-3" />
                          {company.totalMeetings} {company.totalMeetings === 1 ? 'reunião' : 'reuniões'}
                        </Badge>
                      )}
                      {isMultiClient && (
                        <Badge variant="secondary" className="text-xs">
                          Multi-cliente
                        </Badge>
                      )}
                    </div>
                  </div>
                  
                  {/* Latest update date */}
                  <p className="text-xs text-muted-foreground mb-2">
                    Última atualização: {format(new Date(company.latestUpdatedAt), "dd/MM/yy", { locale: ptBR })}
                  </p>
                  
                  <div className="border-t pt-2 mt-2 space-y-1.5">
                    {company.assignments.map((assignment) => (
                      <div key={assignment.id} className="flex items-center justify-between text-sm group">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-xs">
                            {assignment.clientName}
                          </Badge>
                          <span className="text-muted-foreground">→</span>
                          <span>{assignment.repName}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground group-hover:hidden">
                            {format(new Date(assignment.createdAt), "dd/MM/yy", { locale: ptBR })}
                          </span>
                          <div className="hidden group-hover:flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              onClick={() => openEditDialog({
                                ...assignment,
                                companyName: company.companyName,
                                companyEmail: company.companyEmail
                              })}
                            >
                              <Pencil className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 text-destructive hover:text-destructive"
                              onClick={() => handleDelete(assignment.id)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <Pagination className="mt-4">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                />
              </PaginationItem>
              
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(page => {
                  return page === 1 || 
                         page === totalPages || 
                         Math.abs(page - currentPage) <= 1;
                })
                .map((page, idx, arr) => (
                  <span key={page}>
                    {idx > 0 && arr[idx - 1] !== page - 1 && (
                      <PaginationItem>
                        <PaginationEllipsis />
                      </PaginationItem>
                    )}
                    <PaginationItem>
                      <PaginationLink 
                        isActive={page === currentPage}
                        onClick={() => setCurrentPage(page)}
                        className="cursor-pointer"
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  </span>
                ))
              }
              
              <PaginationItem>
                <PaginationNext 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}

        <p className="text-xs text-muted-foreground mt-4">
          Mostrando {Math.min((currentPage - 1) * itemsPerPage + 1, filteredCompanies.length)} - {Math.min(currentPage * itemsPerPage, filteredCompanies.length)} de {filteredCompanies.length} empresas
          {filteredCompanies.length !== totalCompanies && ` (${totalCompanies} total)`}
        </p>
      </CardContent>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar Atribuição</DialogTitle>
            <DialogDescription>
              Altere os dados da empresa e atribuição
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label>Nome da Empresa</Label>
              <Input
                value={editCompanyName}
                onChange={(e) => setEditCompanyName(e.target.value)}
                placeholder="Nome da empresa"
              />
            </div>
            <div className="space-y-2">
              <Label>Email da Empresa</Label>
              <Input
                type="email"
                value={editCompanyEmail}
                onChange={(e) => setEditCompanyEmail(e.target.value)}
                placeholder="email@empresa.com"
              />
            </div>
            <div className="space-y-2">
              <Label>Representante</Label>
              <Select value={editRepId} onValueChange={setEditRepId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {salesReps.map(rep => (
                    <SelectItem key={rep.id} value={rep.id}>
                      {rep.full_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Cliente</Label>
              <Select value={editClientId} onValueChange={setEditClientId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map(client => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button 
              onClick={handleEdit} 
              className="w-full" 
              disabled={isSubmitting || !editCompanyName.trim()}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
