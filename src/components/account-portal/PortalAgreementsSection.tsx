import { useState } from 'react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Plus, Pencil, Trash2, Target, ArrowRight } from 'lucide-react';
import { useAgreements, type ImprovementAgreement } from '@/hooks/useClientProposals';

const STATUS: Record<ImprovementAgreement['status'], { label: string; variant: 'default' | 'outline' | 'destructive' }> = {
  on_track: { label: 'On track', variant: 'default' },
  at_risk: { label: 'At risk', variant: 'destructive' },
  done: { label: 'Done', variant: 'outline' },
};

interface Props {
  clientId: string;
  isStaff: boolean;
}

export default function PortalAgreementsSection({ clientId, isStaff }: Props) {
  const { agreements, isLoading, upsert, remove } = useAgreements(clientId);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base">Plan &amp; agreements</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            What we agreed to work on next — goals, targets and timelines.
          </p>
        </div>
        {isStaff && (
          <AgreementEditor
            trigger={
              <Button size="sm" variant="outline" className="gap-2 shrink-0">
                <Plus className="h-4 w-4" /> New item
              </Button>
            }
            onSubmit={(a) =>
              upsert.mutate(a, {
                onSuccess: () => toast.success('Agreement saved.'),
                onError: () => toast.error("Couldn't save."),
              })
            }
          />
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-20 rounded-lg" />
          </div>
        ) : agreements.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">No plan items or agreements yet.</p>
        ) : (
          <div className="space-y-3">
            {agreements.map((a) => (
              <div key={a.id} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="h-4 w-4 text-primary" />
                    <p className="font-medium leading-tight">{a.title}</p>
                  </div>
                  <Badge variant={STATUS[a.status].variant} className="text-[10px]">
                    {STATUS[a.status].label}
                  </Badge>
                </div>

                {a.target_metric && (
                  <p className="mt-1 text-xs text-muted-foreground">Metric: {a.target_metric}</p>
                )}

                {(a.baseline_value != null || a.goal_value != null) && (
                  <div className="mt-1.5 flex items-center gap-2 text-sm">
                    <span className="text-muted-foreground">
                      {a.baseline_value != null ? `${a.baseline_value}${a.unit ? ` ${a.unit}` : ''}` : '—'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="font-semibold">
                      {a.goal_value != null ? `${a.goal_value}${a.unit ? ` ${a.unit}` : ''}` : '—'}
                    </span>
                  </div>
                )}

                {a.progress_notes && (
                  <p className="mt-1.5 text-xs text-muted-foreground">{a.progress_notes}</p>
                )}

                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    {[a.owner ? `owner: ${a.owner}` : '', a.due_date ? `due ${a.due_date}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {isStaff && (
                    <div className="flex items-center gap-1">
                      <AgreementEditor
                        agreement={a}
                        trigger={
                          <Button size="icon" variant="ghost" className="h-7 w-7">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        }
                        onSubmit={(patch) =>
                          upsert.mutate(
                            { ...patch, id: a.id },
                            {
                              onSuccess: () => toast.success('Agreement updated.'),
                              onError: () => toast.error("Couldn't save."),
                            },
                          )
                        }
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive"
                        onClick={() =>
                          remove.mutate(a.id, {
                            onSuccess: () => toast.success('Agreement removed.'),
                            onError: () => toast.error("Couldn't remove."),
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AgreementEditor({
  agreement,
  trigger,
  onSubmit,
}: {
  agreement?: ImprovementAgreement;
  trigger: React.ReactNode;
  onSubmit: (a: Partial<ImprovementAgreement> & { title: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(agreement?.title ?? '');
  const [metric, setMetric] = useState(agreement?.target_metric ?? '');
  const [baseline, setBaseline] = useState(agreement?.baseline_value?.toString() ?? '');
  const [goal, setGoal] = useState(agreement?.goal_value?.toString() ?? '');
  const [unit, setUnit] = useState(agreement?.unit ?? '');
  const [owner, setOwner] = useState(agreement?.owner ?? '');
  const [dueDate, setDueDate] = useState(agreement?.due_date ?? '');
  const [status, setStatus] = useState<ImprovementAgreement['status']>(agreement?.status ?? 'on_track');
  const [notes, setNotes] = useState(agreement?.progress_notes ?? '');

  const submit = () => {
    if (!title.trim()) {
      toast.error('Enter the agreement title.');
      return;
    }
    onSubmit({
      title: title.trim(),
      target_metric: metric || null,
      baseline_value: baseline ? Number(baseline) : null,
      goal_value: goal ? Number(goal) : null,
      unit: unit || null,
      owner: owner || null,
      due_date: dueDate || null,
      status,
      progress_notes: notes || null,
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <h3 className="text-lg font-semibold">{agreement ? 'Edit agreement' : 'New improvement agreement'}</h3>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g.: Increase conversion at the Proposal stage" />
          </div>
          <div className="space-y-1">
            <Label>Target metric</Label>
            <Input value={metric} onChange={(e) => setMetric(e.target.value)} placeholder="e.g.: Proposal → Won conversion" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label>Current</Label>
              <Input type="number" value={baseline} onChange={(e) => setBaseline(e.target.value)} placeholder="20" />
            </div>
            <div className="space-y-1">
              <Label>Goal</Label>
              <Input type="number" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="30" />
            </div>
            <div className="space-y-1">
              <Label>Unit</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="% / days" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Owner (SalesOps)</Label>
              <Input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="e.g.: Demo Person" />
            </div>
            <div className="space-y-1">
              <Label>Due date</Label>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <select
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value as ImprovementAgreement['status'])}
            >
              <option value="on_track">On track</option>
              <option value="at_risk">At risk</option>
              <option value="done">Done</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label>Progress notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
