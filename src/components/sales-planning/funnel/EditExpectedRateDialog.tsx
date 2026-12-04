import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromName: string;
  toName: string;
  currentExpected: number | null;
  calculated: number | null;
  onSave: (rate: number) => Promise<void>;
}

export function EditExpectedRateDialog({
  open,
  onOpenChange,
  fromName,
  toName,
  currentExpected,
  calculated,
  onSave,
}: Props) {
  const [pct, setPct] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setPct(currentExpected != null ? (currentExpected * 100).toFixed(1) : '');
    }
  }, [open, currentExpected]);

  const handleUseCalculated = () => {
    if (calculated != null) setPct((calculated * 100).toFixed(1));
  };

  const handleSave = async () => {
    const num = parseFloat(pct);
    if (Number.isNaN(num) || num < 0 || num > 100) return;
    setSaving(true);
    try {
      await onSave(num / 100);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Taxa esperada: {fromName} → {toName}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <Label htmlFor="rate">Taxa esperada (%)</Label>
            <Input
              id="rate"
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={pct}
              onChange={(e) => setPct(e.target.value)}
              placeholder="ex: 25"
            />
          </div>
          {calculated != null && (
            <Button variant="outline" size="sm" onClick={handleUseCalculated} className="w-full">
              Usar calculada como esperada ({(calculated * 100).toFixed(1)}%)
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
