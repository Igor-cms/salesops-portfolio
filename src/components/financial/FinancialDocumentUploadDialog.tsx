import { useState, useRef, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarIcon, Upload, File, X } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { toast } from '@/hooks/use-toast';
import { getErrorMessage } from './financialDatabase';

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
}

interface Client {
  id: string;
  name: string;
}

interface FinancialDocumentUploadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: Profile[];
  clients: Client[];
  defaultType: FinancialDocumentType;
  onSuccess: () => void;
  // Pre-fill props for opening from requirements panel
  prefillEntityType?: 'client' | 'employee';
  prefillEntityId?: string;
  prefillMonth?: Date;
}

const DOC_TYPES = [
  { value: 'nota_fiscal', label: 'Nota Fiscal' },
  { value: 'contrato_trabalho', label: 'Contrato Trabalhista' },
  { value: 'comprovante_pagamento', label: 'Comprovante de Pagamento' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'recibo', label: 'Recibo' },
  { value: 'outros', label: 'Outros' },
] as const;

export type FinancialDocumentType = typeof DOC_TYPES[number]['value'];

export function isFinancialDocumentType(value: string): value is FinancialDocumentType {
  return DOC_TYPES.some((type) => type.value === value);
}

export function FinancialDocumentUploadDialog({
  open,
  onOpenChange,
  profiles,
  clients,
  defaultType,
  onSuccess,
  prefillEntityType,
  prefillEntityId,
  prefillMonth,
}: FinancialDocumentUploadDialogProps) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formData, setFormData] = useState({
    type: defaultType,
    name: '',
    description: '',
    reference_month: prefillMonth || null as Date | null,
    user_id: prefillEntityType === 'employee' && prefillEntityId ? prefillEntityId : '',
    client_id: prefillEntityType === 'client' && prefillEntityId ? prefillEntityId : '',
    nota_fiscal_entity: prefillEntityType || 'client' as 'client' | 'employee',
  });

  // Update form when prefill props change (when opening from requirements panel).
  // Era useState(() => ...), que roda uma única vez na montagem e ignora as
  // props seguintes — abrir o dialog pelo botão "Enviar" do painel de pendências
  // não pré-preenchia pessoa/cliente/mês.
  useEffect(() => {
    if (open && prefillEntityType && prefillEntityId) {
      setFormData(prev => ({
        ...prev,
        type: defaultType,
        reference_month: prefillMonth || null,
        user_id: prefillEntityType === 'employee' ? prefillEntityId : '',
        client_id: prefillEntityType === 'client' ? prefillEntityId : '',
        nota_fiscal_entity: prefillEntityType,
      }));
    }
  }, [open, prefillEntityType, prefillEntityId, prefillMonth, defaultType]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      if (!formData.name) {
        setFormData(prev => ({ ...prev, name: file.name }));
      }
    }
  };

  const handleSubmit = async () => {
    if (!selectedFile || !user) {
      toast({
        title: 'Erro',
        description: 'Selecione um arquivo para enviar.',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.name) {
      toast({
        title: 'Erro',
        description: 'Digite um nome para o documento.',
        variant: 'destructive',
      });
      return;
    }

    setUploading(true);

    try {
      // Chave do Storage: só timestamp + extensão. Usar o nome bruto do arquivo
      // quebra com acentos, espaços e caracteres como '#'. O nome original do
      // documento continua legível na coluna `name` da tabela.
      const fileExt = selectedFile.name.includes('.')
        ? selectedFile.name.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '')
        : '';
      const timestamp = Date.now();
      const filePath = `${formData.type}/${timestamp}${fileExt ? `.${fileExt}` : ''}`;

      // Upload file to storage
      const { error: uploadError } = await supabase.storage
        .from('financial-documents')
        .upload(filePath, selectedFile);

      if (uploadError) throw uploadError;

      // Save document reference to database
      const { error: dbError } = await supabase
        .from('financial_documents')
        .insert({
          type: formData.type,
          name: formData.name,
          description: formData.description || null,
          file_path: filePath,
          file_type: selectedFile.type,
          file_size: selectedFile.size,
          reference_month: formData.reference_month 
            ? format(formData.reference_month, 'yyyy-MM-01') 
            : null,
          user_id: formData.user_id && formData.user_id !== 'none' ? formData.user_id : null,
          client_id: formData.client_id && formData.client_id !== 'none' ? formData.client_id : null,
          created_by: user.id,
        });

      if (dbError) throw dbError;

      toast({
        title: 'Sucesso',
        description: 'Documento enviado com sucesso.',
      });

      // Reset form
      setSelectedFile(null);
      setFormData({
        type: defaultType,
        name: '',
        description: '',
        reference_month: null,
        user_id: '',
        client_id: '',
        nota_fiscal_entity: 'client',
      });

      onOpenChange(false);
      onSuccess();
    } catch (error: unknown) {
      toast({
        title: 'Erro ao enviar',
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleClose = () => {
    if (!uploading) {
      setSelectedFile(null);
      setFormData({
        type: defaultType,
        name: '',
        description: '',
        reference_month: null,
        user_id: '',
        client_id: '',
        nota_fiscal_entity: 'client',
      });
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Enviar Documento</DialogTitle>
          <DialogDescription>
            Faça upload de notas fiscais, contratos ou invoices
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* File Upload Area */}
          <div
            className={cn(
              'border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors',
              selectedFile ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50'
            )}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={handleFileSelect}
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
            />
            {selectedFile ? (
              <div className="flex items-center justify-center gap-3">
                <File className="h-8 w-8 text-primary" />
                <div className="text-left">
                  <p className="font-medium">{selectedFile.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedFile(null);
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <>
                <Upload className="h-10 w-10 mx-auto mb-2 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Clique para selecionar ou arraste o arquivo aqui
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  PDF, DOC, DOCX, XLS, XLSX, PNG, JPG (máx. 20MB)
                </p>
              </>
            )}
          </div>

          {/* Document Type */}
          <div className="space-y-2">
            <Label>Tipo de Documento</Label>
            <Select
              value={formData.type}
              onValueChange={(value) => {
                if (isFinancialDocumentType(value)) {
                  setFormData(prev => ({ ...prev, type: value }));
                }
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOC_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Document Name */}
          <div className="space-y-2">
            <Label>Nome do Documento</Label>
            <Input
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder="Ex: NF-001234"
            />
          </div>

          {/* Description */}
          <div className="space-y-2">
            <Label>Descrição (opcional)</Label>
            <Textarea
              value={formData.description}
              onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
              placeholder="Descrição adicional..."
              className="resize-none"
            />
          </div>

          {/* Reference Month */}
          <div className="space-y-2">
            <Label>Mês de Referência (opcional)</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !formData.reference_month && 'text-muted-foreground'
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {formData.reference_month ? (
                    format(formData.reference_month, 'MMMM yyyy', { locale: ptBR })
                  ) : (
                    'Selecione o mês'
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={formData.reference_month || undefined}
                  onSelect={(date) => setFormData(prev => ({ ...prev, reference_month: date || null }))}
                  initialFocus
                  className={cn("p-3 pointer-events-auto")}
                />
              </PopoverContent>
            </Popover>
          </div>

          {/* Conditional fields based on document type */}
          {(formData.type === 'contrato_trabalho' || formData.type === 'comprovante_pagamento') && (
            <div className="space-y-2">
              <Label>Funcionário</Label>
              <Select
                value={formData.user_id}
                onValueChange={(value) => setFormData(prev => ({ ...prev, user_id: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o funcionário" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum</SelectItem>
                  {profiles.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.full_name || profile.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {formData.type === 'nota_fiscal' && (
            <>
              {/* Entity Type Selector */}
              <div className="space-y-3">
                <Label>Associar a</Label>
                <RadioGroup
                  value={formData.nota_fiscal_entity}
                  onValueChange={(value: 'client' | 'employee') => 
                    setFormData(prev => ({ 
                      ...prev, 
                      nota_fiscal_entity: value,
                      user_id: '',
                      client_id: '',
                    }))
                  }
                  className="flex gap-4"
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="client" id="entity-client" />
                    <Label htmlFor="entity-client" className="font-normal cursor-pointer">Cliente</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="employee" id="entity-employee" />
                    <Label htmlFor="entity-employee" className="font-normal cursor-pointer">Funcionário</Label>
                  </div>
                </RadioGroup>
              </div>

              {/* Client Select (for nota fiscal) */}
              {formData.nota_fiscal_entity === 'client' && (
                <div className="space-y-2">
                  <Label>Cliente</Label>
                  <Select
                    value={formData.client_id}
                    onValueChange={(value) => setFormData(prev => ({ ...prev, client_id: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o cliente" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {clients.map((client) => (
                        <SelectItem key={client.id} value={client.id}>
                          {client.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Employee Select (for nota fiscal) */}
              {formData.nota_fiscal_entity === 'employee' && (
                <div className="space-y-2">
                  <Label>Funcionário</Label>
                  <Select
                    value={formData.user_id}
                    onValueChange={(value) => setFormData(prev => ({ ...prev, user_id: value }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o funcionário" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Nenhum</SelectItem>
                      {profiles.map((profile) => (
                        <SelectItem key={profile.id} value={profile.id}>
                          {profile.full_name || profile.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </>
          )}

          {formData.type === 'invoice' && (
            <div className="space-y-2">
              <Label>Cliente</Label>
              <Select
                value={formData.client_id}
                onValueChange={(value) => setFormData(prev => ({ ...prev, client_id: value }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum</SelectItem>
                  {clients.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={uploading}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={uploading || !selectedFile}>
            {uploading ? 'Enviando...' : 'Enviar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
