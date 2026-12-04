import { Eye, X, Shield } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useViewAs } from '@/contexts/ViewAsContext';

const roleLabels: Record<string, string> = {
  owner: 'Owner',
  developer: 'Developer',
  manager: 'Manager',
  sales_rep: 'Sales Rep',
};

export function ViewAsBanner() {
  const { viewingAsUser, stopViewingAs, simulatedRole, stopSimulatingRole } = useViewAs();

  if (viewingAsUser) {
    return (
      <div className="fixed top-0 left-0 right-0 z-[100] bg-amber-500 text-amber-950 px-4 py-2 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-2">
          <Eye className="h-4 w-4" />
          <span className="font-medium">
            Visualizando como: {viewingAsUser.full_name || viewingAsUser.email}
          </span>
          <span className="text-amber-800 text-sm">
            ({viewingAsUser.email})
          </span>
          <span className="ml-2 text-xs bg-amber-600/30 px-2 py-0.5 rounded">
            Modo somente leitura
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={stopViewingAs}
          className="text-amber-950 hover:bg-amber-600/30 hover:text-amber-950"
        >
          <X className="h-4 w-4 mr-1" />
          Sair da visualização
        </Button>
      </div>
    );
  }

  if (simulatedRole) {
    return (
      <div className="fixed top-0 left-0 right-0 z-[100] bg-violet-500 text-white px-4 py-2 flex items-center justify-between shadow-lg">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4" />
          <span className="font-medium">
            Simulando role: {roleLabels[simulatedRole] || simulatedRole}
          </span>
          <span className="ml-2 text-xs bg-violet-600/30 px-2 py-0.5 rounded">
            Modo de teste
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={stopSimulatingRole}
          className="text-white hover:bg-violet-600/30 hover:text-white"
        >
          <X className="h-4 w-4 mr-1" />
          Voltar ao normal
        </Button>
      </div>
    );
  }

  return null;
}
