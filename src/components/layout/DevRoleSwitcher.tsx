import { Shield } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useViewAs, SimulatedRole } from '@/contexts/ViewAsContext';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const roleLabels: Record<string, string> = {
  owner: 'Owner',
  developer: 'Developer',
  manager: 'Manager',
  sales_rep: 'Sales Rep',
};

export function DevRoleSwitcher() {
  const { isDeveloper, isOwner } = useAuth();
  const { simulatedRole, startSimulatingRole, stopSimulatingRole, isViewingAs } = useViewAs();

  // Only show for actual developers/owners, and not when viewing as another user
  if ((!isDeveloper && !isOwner) || isViewingAs) return null;

  return (
    <div className="flex items-center gap-2">
      <Shield className="h-3.5 w-3.5 text-muted-foreground" />
      <Select
        value={simulatedRole || 'real'}
        onValueChange={(value) => {
          if (value === 'real') {
            stopSimulatingRole();
          } else {
            startSimulatingRole(value as SimulatedRole);
          }
        }}
      >
        <SelectTrigger className="h-7 w-[130px] text-xs bg-sidebar-accent border-sidebar-border text-sidebar-foreground">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="real" className="text-xs">Role real</SelectItem>
          {Object.entries(roleLabels).map(([key, label]) => (
            <SelectItem key={key} value={key} className="text-xs">
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
