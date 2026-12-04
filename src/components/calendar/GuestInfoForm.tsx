import { memo, useState, useEffect, useMemo, useCallback } from 'react';
import { Building, Mail, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export interface GuestInfo {
  name: string;
  email: string;
  company: string;
}

interface GuestInfoFormProps {
  onGuestInfoChange: (info: GuestInfo) => void;
  initialValues?: GuestInfo;
  isCheckingPrior: boolean;
}

function GuestInfoFormComponent({
  onGuestInfoChange,
  initialValues,
  isCheckingPrior
}: GuestInfoFormProps) {
  // Local state for instant typing response
  const [name, setName] = useState(initialValues?.name || '');
  const [email, setEmail] = useState(initialValues?.email || '');
  const [company, setCompany] = useState(initialValues?.company || '');

  // Sync with initial values when they change (e.g., form reset)
  useEffect(() => {
    setName(initialValues?.name || '');
    setEmail(initialValues?.email || '');
    setCompany(initialValues?.company || '');
  }, [initialValues?.name, initialValues?.email, initialValues?.company]);

  // Debounce updates to parent (300ms delay)
  useEffect(() => {
    const timer = setTimeout(() => {
      onGuestInfoChange({ name, email, company });
    }, 300);
    return () => clearTimeout(timer);
  }, [name, email, company, onGuestInfoChange]);

  // Memoize email validation
  const isEmailInvalid = useMemo(() => {
    return email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }, [email]);

  const handleNameChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setName(e.target.value);
  }, []);

  const handleEmailChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
  }, []);

  const handleCompanyChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setCompany(e.target.value);
  }, []);

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-2 pt-3 px-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Building className="h-4 w-4" />
          Convidado
        </CardTitle>
      </CardHeader>
      <CardContent className="px-3 pb-3 space-y-2">
        <div>
          <Label htmlFor="guestName" className="text-[10px]">Nome *</Label>
          <Input
            id="guestName"
            value={name}
            onChange={handleNameChange}
            placeholder="Nome completo"
            className="h-8 text-sm"
          />
        </div>

        <div>
          <Label htmlFor="guestEmail" className="text-[10px]">Email *</Label>
          <div className="relative">
            <Mail className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              id="guestEmail"
              type="email"
              value={email}
              onChange={handleEmailChange}
              placeholder="email@empresa.com"
              className={cn(
                "pl-7 h-8 text-sm",
                isEmailInvalid && "border-destructive"
              )}
            />
          </div>
          {isEmailInvalid && (
            <p className="text-[10px] text-destructive mt-1">
              Email inválido
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="guestCompany" className="text-[10px]">Empresa *</Label>
          <div className="relative">
            <Building className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              id="guestCompany"
              value={company}
              onChange={handleCompanyChange}
              placeholder="Nome da empresa"
              className="pl-7 h-8 text-sm"
            />
          </div>
          {isCheckingPrior && (
            <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
              <Loader2 className="h-2 w-2 animate-spin" />
              Verificando...
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// Memoize to prevent re-renders from parent calendar view updates
export const GuestInfoForm = memo(GuestInfoFormComponent);
