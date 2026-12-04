import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
}

interface PersonnelCost {
  id: string;
  user_id: string;
  fixed_salary: number;
  benefits: number;
  other_fixed_costs: number;
  notes: string | null;
  effective_from: string;
}

interface PersonnelCostDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile | null;
  cost: PersonnelCost | null;
  onSave: (data: {
    fixed_salary: number;
    benefits: number;
    other_fixed_costs: number;
    notes: string;
  }) => void;
}

const formSchema = z.object({
  fixed_salary: z.coerce.number().min(0, 'Valor deve ser maior ou igual a 0'),
  benefits: z.coerce.number().min(0, 'Valor deve ser maior ou igual a 0'),
  other_fixed_costs: z.coerce.number().min(0, 'Valor deve ser maior ou igual a 0'),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export function PersonnelCostDialog({
  open,
  onOpenChange,
  profile,
  cost,
  onSave,
}: PersonnelCostDialogProps) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fixed_salary: 0,
      benefits: 0,
      other_fixed_costs: 0,
      notes: '',
    },
  });

  useEffect(() => {
    if (cost) {
      form.reset({
        fixed_salary: cost.fixed_salary,
        benefits: cost.benefits,
        other_fixed_costs: cost.other_fixed_costs,
        notes: cost.notes || '',
      });
    } else {
      form.reset({
        fixed_salary: 0,
        benefits: 0,
        other_fixed_costs: 0,
        notes: '',
      });
    }
  }, [cost, form]);

  const handleSubmit = (values: FormValues) => {
    onSave({
      fixed_salary: values.fixed_salary,
      benefits: values.benefits,
      other_fixed_costs: values.other_fixed_costs,
      notes: values.notes || '',
    });
  };

  const watchedValues = form.watch();
  const total =
    (Number(watchedValues.fixed_salary) || 0) +
    (Number(watchedValues.benefits) || 0) +
    (Number(watchedValues.other_fixed_costs) || 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {cost ? 'Editar' : 'Adicionar'} Custos de Pessoal
          </DialogTitle>
          <DialogDescription>
            {profile?.full_name || profile?.email}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="fixed_salary"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Salário Fixo (R$)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Salário mensal bruto
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="benefits"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Benefícios (R$)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Vale refeição, transporte, plano de saúde, etc.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="other_fixed_costs"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Outros Custos Fixos (R$)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Equipamentos, softwares, outros custos recorrentes
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Observações</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Observações adicionais..."
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Total Preview */}
            <div className="bg-muted/50 rounded-lg p-4">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Total Fixo Mensal</span>
                <span className="text-lg font-bold text-primary">
                  {new Intl.NumberFormat('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  }).format(total)}
                </span>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
