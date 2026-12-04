import { useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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
import { Crown, Users, User, Mail, X, Send, UserPlus } from "lucide-react";

interface TeamMember {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
  is_calendar_connected?: boolean;
}

interface Client {
  id: string;
  name: string;
}

interface Expectation {
  id: string;
  message: string;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
  to_user: {
    full_name: string | null;
    email: string;
  };
}

interface ClientTeamViewProps {
  clients: Client[];
  selectedClientId: string | null;
  onClientChange: (clientId: string) => void;
  teamMembers: TeamMember[];
  expectations: Expectation[];
  isManager: boolean;
  onUnassignUser: (userId: string) => void;
  onAssignClick: () => void;
  onSendExpectationClick: () => void;
}

export function ClientTeamView({
  clients,
  selectedClientId,
  onClientChange,
  teamMembers,
  expectations,
  isManager,
  onUnassignUser,
  onAssignClick,
  onSendExpectationClick,
}: ClientTeamViewProps) {
  const selectedClient = clients.find((c) => c.id === selectedClientId);
  const managers = teamMembers.filter((m) => m.roles.includes("manager"));
  const salesReps = teamMembers.filter(
    (m) => m.roles.includes("sales_rep") && !m.roles.includes("manager")
  );

  return (
    <div className="space-y-6">
      {/* Client Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Select value={selectedClientId || ""} onValueChange={onClientChange}>
            <SelectTrigger className="w-[250px]">
              <SelectValue placeholder="Selecione um cliente" />
            </SelectTrigger>
            <SelectContent>
              {clients.map((client) => (
                <SelectItem key={client.id} value={client.id}>
                  {client.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isManager && selectedClient && (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onSendExpectationClick}>
              <Send className="h-4 w-4 mr-2" />
              Expectativa
            </Button>
            <Button size="sm" onClick={onAssignClick}>
              <UserPlus className="h-4 w-4 mr-2" />
              Atribuir
            </Button>
          </div>
        )}
      </div>

      {!selectedClient ? (
        <div className="text-center py-12 text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-3 opacity-30" />
          <p>Selecione um cliente para ver a equipe</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Team Members */}
          <div className="lg:col-span-2 space-y-4">
            {/* Managers */}
            {managers.length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Crown className="h-4 w-4 text-amber-500" />
                    Managers
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {managers.map((manager) => (
                      <div
                        key={manager.id}
                        className="flex items-center gap-3 p-3 rounded-lg bg-muted/50"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">
                            {manager.full_name?.charAt(0) || manager.email.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">
                            {manager.full_name || "Sem nome"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {manager.email}
                          </p>
                        </div>
                        <Badge variant="secondary" className="shrink-0">
                          Manager
                        </Badge>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Sales Reps */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="h-4 w-4 text-primary" />
                  Sales Representatives
                </CardTitle>
                <CardDescription>Atribuídos a {selectedClient.name}</CardDescription>
              </CardHeader>
              <CardContent>
                {salesReps.length === 0 ? (
                  <div className="text-center py-6 text-muted-foreground">
                    <User className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p className="text-sm">Nenhum rep atribuído</p>
                    {isManager && (
                      <Button variant="link" size="sm" onClick={onAssignClick}>
                        Atribuir alguém
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {salesReps.map((rep) => (
                      <div
                        key={rep.id}
                        className="flex items-center gap-3 p-3 rounded-lg bg-muted/50"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">
                            {rep.full_name?.charAt(0) || rep.email.charAt(0)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">
                            {rep.full_name || "Sem nome"}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {rep.email}
                          </p>
                        </div>
                        <Badge variant="outline" className="shrink-0">
                          Sales Rep
                        </Badge>
                        {isManager && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => onUnassignUser(rep.id)}
                            className="text-destructive hover:text-destructive shrink-0"
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Expectations */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Mail className="h-4 w-4" />
                Expectativas Recentes
              </CardTitle>
            </CardHeader>
            <CardContent>
              {expectations.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">
                  Nenhuma expectativa enviada
                </p>
              ) : (
                <div className="space-y-3">
                  {expectations.slice(0, 5).map((exp) => (
                    <div key={exp.id} className="border-l-2 border-primary pl-3">
                      <p className="text-sm font-medium">
                        Para: {exp.to_user.full_name || exp.to_user.email}
                      </p>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {exp.message}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {new Date(exp.created_at).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
