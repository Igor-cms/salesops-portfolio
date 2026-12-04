import { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useClient } from '@/contexts/ClientContext';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown, LogOut, Building2 } from 'lucide-react';

interface ClientPortalLayoutProps {
  children: ReactNode;
}

/**
 * Layout enxuto do Painel da Conta — sem a sidebar interna do app.
 * Usado tanto pelo cliente externo (role 'client', travado no seu próprio
 * client_id) quanto pela equipe SalesOps, que pode trocar de conta no seletor.
 */
export default function ClientPortalLayout({ children }: ClientPortalLayoutProps) {
  const { profile, signOut, isManager, isSalesRep } = useAuth();
  const { clients, selectedClient, setSelectedClient } = useClient();
  const navigate = useNavigate();

  // Só a equipe SalesOps (manager/sales_rep) pode alternar de cliente aqui.
  const isStaff = isManager || isSalesRep;
  const canSwitchClient = isStaff && clients.length > 1;

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-background flex flex-col dark">
      <header className="flex items-center justify-between gap-3 px-4 lg:px-8 h-[57px] border-b border-border bg-card">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            {selectedClient?.logo_url ? (
              <img
                src={selectedClient.logo_url}
                alt={selectedClient.name}
                className="w-8 h-8 rounded-lg object-cover"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
                <span className="text-sm font-bold text-primary-foreground">Tr</span>
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-sm truncate">
                {selectedClient?.name || 'Account Portal'}
              </p>
              <p className="text-xs text-muted-foreground">Account Portal · SalesOps</p>
            </div>
          </div>

          {canSwitchClient && (
            <Select
              value={selectedClient?.id || ''}
              onValueChange={(value) => {
                const client = clients.find((c) => c.id === value);
                if (client) setSelectedClient(client);
              }}
            >
              <SelectTrigger className="w-[200px] hidden md:flex">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <SelectValue placeholder="Select account" />
                </div>
              </SelectTrigger>
              <SelectContent>
                {clients.map((client) => (
                  <SelectItem key={client.id} value={client.id}>
                    {client.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="gap-2">
              <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center">
                <span className="text-xs font-medium">
                  {profile?.full_name?.charAt(0) || profile?.email?.charAt(0) || '?'}
                </span>
              </div>
              <span className="hidden sm:inline text-sm truncate max-w-[160px]">
                {profile?.full_name || profile?.email}
              </span>
              <ChevronDown className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>My account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <main className="flex-1 p-4 lg:p-8 overflow-auto">
        <div className="mx-auto w-full max-w-6xl space-y-6">{children}</div>
      </main>
    </div>
  );
}
