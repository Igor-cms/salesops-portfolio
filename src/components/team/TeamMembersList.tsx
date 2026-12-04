import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Crown,
  User,
  Shield,
  Calendar,
  Loader2,
  Search,
  Pencil,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Users,
  Copy,
  Check,
  Clock,
  Key,
  Target,
  Eye,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface TeamMember {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
  is_calendar_connected?: boolean;
  is_active?: boolean;
}

interface PendingInvite {
  id: string;
  email: string;
  full_name: string | null;
  intended_role: string;
  invite_link: string | null;
  created_at: string;
}

type SortField = "name" | "email" | "role" | "calendar";
type SortDirection = "asc" | "desc";

interface TeamMembersListProps {
  members: TeamMember[];
  pendingInvites?: PendingInvite[];
  currentUserId?: string;
  isManager: boolean;
  isOwner?: boolean;
  isConnectingCalendar: boolean;
  onConnectCalendar: () => void;
  onEditRole: (member: TeamMember) => void;
  onGeneratePasswordLink?: (member: TeamMember) => void;
  isGeneratingLink?: boolean;
  onViewAs?: (member: TeamMember) => void;
  onToggleActive?: (member: TeamMember, isActive: boolean) => void;
}

export function TeamMembersList({
  members,
  pendingInvites = [],
  currentUserId,
  isManager,
  isOwner,
  isConnectingCalendar,
  onConnectCalendar,
  onEditRole,
  onGeneratePasswordLink,
  isGeneratingLink,
  onViewAs,
  onToggleActive,
}: TeamMembersListProps) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterRole, setFilterRole] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  const filteredMembers = useMemo(() => {
    return members.filter((m) => {
      const matchesSearch =
        !search ||
        m.full_name?.toLowerCase().includes(search.toLowerCase()) ||
        m.email.toLowerCase().includes(search.toLowerCase());

      const matchesRole =
        filterRole === "all" ||
        (filterRole === "manager" && m.roles.includes("manager")) ||
        (filterRole === "sales_rep" && m.roles.includes("sales_rep") && !m.roles.includes("manager")) ||
        (filterRole === "owner" && m.roles.includes("owner")) ||
        (filterRole === "developer" && m.roles.includes("developer"));

      return matchesSearch && matchesRole;
    });
  }, [members, search, filterRole]);

  const sortedMembers = useMemo(() => {
    const sorted = [...filteredMembers];
    sorted.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case "name":
          comparison = (a.full_name || a.email).localeCompare(b.full_name || b.email);
          break;
        case "email":
          comparison = a.email.localeCompare(b.email);
          break;
        case "role":
          {
          const roleA = a.roles.includes("owner") ? 0 : a.roles.includes("manager") ? 1 : 2;
          const roleB = b.roles.includes("owner") ? 0 : b.roles.includes("manager") ? 1 : 2;
          comparison = roleA - roleB;
          break;
          }
        case "calendar":
          comparison = (a.is_calendar_connected ? 1 : 0) - (b.is_calendar_connected ? 1 : 0);
          break;
      }
      return sortDirection === "asc" ? comparison : -comparison;
    });
    return sorted;
  }, [filteredMembers, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const getSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 ml-1 opacity-50" />;
    return sortDirection === "asc" ? (
      <ArrowUp className="h-3 w-3 ml-1" />
    ) : (
      <ArrowDown className="h-3 w-3 ml-1" />
    );
  };

  const getRoleBadge = (member: TeamMember) => {
    if (member.roles.includes("owner")) {
      return (
        <Badge variant="secondary" className="bg-purple-500/10 text-purple-600">
          <Shield className="h-3 w-3 mr-1" />
          Owner
        </Badge>
      );
    }
    if (member.roles.includes("developer")) {
      return (
        <Badge variant="secondary" className="bg-emerald-500/10 text-emerald-600">
          <Shield className="h-3 w-3 mr-1" />
          Developer
        </Badge>
      );
    }
    if (member.roles.includes("manager")) {
      return (
        <Badge variant="secondary" className="bg-amber-500/10 text-amber-600">
          <Crown className="h-3 w-3 mr-1" />
          Manager
        </Badge>
      );
    }
    if (member.roles.includes("sales_rep")) {
      return (
        <Badge variant="secondary" className="bg-blue-500/10 text-blue-600">
          <User className="h-3 w-3 mr-1" />
          Sales Rep
        </Badge>
      );
    }
    return <Badge variant="outline">No Role</Badge>;
  };

  const handleCopyLink = async (invite: PendingInvite) => {
    if (!invite.invite_link) {
      toast({ title: 'Link não disponível', variant: 'destructive' });
      return;
    }
    try {
      await navigator.clipboard.writeText(invite.invite_link);
      setCopiedId(invite.id);
      toast({ title: 'Link copiado!' });
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast({ title: 'Erro ao copiar', variant: 'destructive' });
    }
  };

  const getRoleLabel = (role: string) => {
    if (role === 'manager') return 'Manager';
    if (role === 'sales_rep') return 'Sales Rep';
    if (role === 'developer') return 'Developer';
    return role;
  };

  if (members.length === 0 && pendingInvites.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
        <p>Nenhum membro na equipe</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou email..."
            className="pl-9 h-9 text-foreground"
          />
        </div>
        <Select value={filterRole} onValueChange={setFilterRole}>
          <SelectTrigger className="w-[150px] h-9">
            <SelectValue placeholder="Filtrar por role" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="owner">Owner</SelectItem>
            <SelectItem value="developer">Developer</SelectItem>
            <SelectItem value="manager">Manager</SelectItem>
            <SelectItem value="sales_rep">Sales Rep</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <button
                  onClick={() => handleSort("name")}
                  className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  Nome
                  {getSortIcon("name")}
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort("email")}
                  className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  Email
                  {getSortIcon("email")}
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort("role")}
                  className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  Role
                  {getSortIcon("role")}
                </button>
              </TableHead>
              <TableHead>
                <button
                  onClick={() => handleSort("calendar")}
                  className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  Calendário
                  {getSortIcon("calendar")}
                </button>
              </TableHead>
              {(isManager || isOwner) && <TableHead>Status</TableHead>}
              {(isManager || isOwner) && <TableHead className="w-[100px]">Ações</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* Pending Invites */}
            {isOwner && pendingInvites.length > 0 && pendingInvites.map((invite) => (
              <TableRow key={`invite-${invite.id}`} className="bg-amber-500/5">
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="text-xs bg-amber-500/20 text-amber-600">
                        {invite.full_name?.charAt(0) || invite.email.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <span className="font-medium">{invite.full_name || "Sem nome"}</span>
                      <Badge variant="outline" className="ml-2 text-amber-600 border-amber-500/30">
                        <Clock className="h-3 w-3 mr-1" />
                        Pendente
                      </Badge>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{invite.email}</TableCell>
                <TableCell>
                  <Badge variant="secondary" className="bg-muted text-muted-foreground">
                    {invite.intended_role === 'manager' ? (
                      <><Crown className="h-3 w-3 mr-1" />{getRoleLabel(invite.intended_role)}</>
                    ) : (
                      <><User className="h-3 w-3 mr-1" />{getRoleLabel(invite.intended_role)}</>
                    )}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-muted-foreground">-</span>
                </TableCell>
                <TableCell>
                  {invite.invite_link ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyLink(invite)}
                      className="text-primary"
                    >
                      {copiedId === invite.id ? (
                        <Check className="h-4 w-4 text-green-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">Sem link</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            
            {/* Active Members */}
            {sortedMembers.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="text-xs bg-muted text-foreground">
                        {member.full_name?.charAt(0) || member.email.charAt(0)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="font-medium text-foreground">{member.full_name || "Sem nome"}</span>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{member.email}</TableCell>
                <TableCell>{getRoleBadge(member)}</TableCell>
                <TableCell>
                  {member.is_calendar_connected ? (
                    <Badge variant="secondary" className="bg-green-500/10 text-green-600">
                      <Calendar className="h-3 w-3 mr-1" />
                      Conectado
                    </Badge>
                  ) : member.id === currentUserId ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={onConnectCalendar}
                      disabled={isConnectingCalendar}
                      className="text-amber-600 border-amber-500/30 hover:bg-amber-500/10"
                    >
                      {isConnectingCalendar ? (
                        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                      ) : (
                        <Calendar className="h-3 w-3 mr-1" />
                      )}
                      Conectar
                    </Button>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      <Calendar className="h-3 w-3 mr-1" />
                      Não conectado
                    </Badge>
                  )}
                </TableCell>
                {(isManager || isOwner) && (
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={member.is_active !== false}
                        onCheckedChange={(checked) => onToggleActive?.(member, checked)}
                        disabled={member.id === currentUserId || member.roles.includes('owner')}
                        className={member.is_active !== false ? 'data-[state=checked]:bg-green-500' : ''}
                      />
                      <span className={`text-xs font-medium ${member.is_active !== false ? 'text-green-600' : 'text-muted-foreground'}`}>
                        {member.is_active !== false ? 'Ativo' : 'Desligado'}
                      </span>
                    </div>
                  </TableCell>
                )}
                {(isManager || isOwner) && (
                  <TableCell>
                    <div className="flex items-center gap-1">
                      {(isManager || isOwner) && onViewAs && member.id !== currentUserId && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onViewAs(member)}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Ver como este usuário</TooltipContent>
                        </Tooltip>
                      )}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/pdi/${member.id}`)}
                          >
                            <Target className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Ver PDI</TooltipContent>
                      </Tooltip>
                      {isOwner && onGeneratePasswordLink && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              onClick={() => onGeneratePasswordLink(member)}
                              disabled={isGeneratingLink}
                            >
                              {isGeneratingLink ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Key className="h-4 w-4" />
                              )}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Gerar link de senha</TooltipContent>
                        </Tooltip>
                      )}
                      {isManager && (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button variant="ghost" size="sm" onClick={() => onEditRole(member)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Editar</TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Mostrando {sortedMembers.length} de {members.length} membros
      </p>
    </div>
  );
}
