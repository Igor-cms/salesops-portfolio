import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TodayMeeting } from './TodayMeetingsCard';

interface SalesRep {
  id: string;
  full_name: string | null;
}

interface MeetingSaleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: TodayMeeting | null;
  salesReps: SalesRep[];
  onSave: (data: {
    resulted_in_sale: boolean;
    closing_sales_rep_id?: string;
    sale_commission_amount?: number;
  }) => Promise<void>;
}

export default function MeetingSaleDialog({
  open,
  onOpenChange,
  meeting,
  salesReps,
  onSave,
}: MeetingSaleDialogProps) {
  const [isSale, setIsSale] = useState(false);
  const [closingRepId, setClosingRepId] = useState<string>('');
  const [commission, setCommission] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Reset form when meeting changes
  useEffect(() => {
    if (meeting) {
      setIsSale(meeting.resulted_in_sale || false);
      setClosingRepId(meeting.closing_sales_rep_id || '');
      setCommission(meeting.sale_commission_amount?.toString() || '');
    }
  }, [meeting]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave({
        resulted_in_sale: isSale,
        closing_sales_rep_id: isSale && closingRepId ? closingRepId : undefined,
        sale_commission_amount: isSale && commission ? parseFloat(commission) : undefined,
      });
      onOpenChange(false);
    } finally {
      setIsSaving(false);
    }
  };

  if (!meeting) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Registrar Venda</DialogTitle>
          <DialogDescription>
            Reunião com {meeting.guest_company || meeting.guest_name || 'Cliente'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="is-sale" className="flex-1">
              Esta reunião resultou em venda?
            </Label>
            <Switch
              id="is-sale"
              checked={isSale}
              onCheckedChange={setIsSale}
            />
          </div>

          {isSale && (
            <>
              <div className="space-y-2">
                <Label htmlFor="sales-rep">Sales Rep que fechou a venda</Label>
                <Select value={closingRepId} onValueChange={setClosingRepId}>
                  <SelectTrigger id="sales-rep">
                    <SelectValue placeholder="Selecione o sales rep" />
                  </SelectTrigger>
                  <SelectContent>
                    {salesReps.map((rep) => (
                      <SelectItem key={rep.id} value={rep.id}>
                        {rep.full_name || rep.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="commission">Valor da Comissão (R$)</Label>
                <Input
                  id="commission"
                  type="number"
                  step="0.01"
                  min="0"
                  value={commission}
                  onChange={(e) => setCommission(e.target.value)}
                  placeholder="0,00"
                />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? 'Salvando...' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
