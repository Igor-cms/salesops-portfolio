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
import { Plus, Pencil, Trash2, Tag } from 'lucide-react';
import { useOffers, type ClientOffer } from '@/hooks/useClientProposals';

const STATUS_LABEL: Record<ClientOffer['status'], string> = {
  active: 'Available',
  accepted: 'Accepted',
  expired: 'Expired',
};

interface Props {
  clientId: string;
  isStaff: boolean;
}

export default function PortalOffersSection({ clientId, isStaff }: Props) {
  const { offers, isLoading, upsert, remove } = useOffers(clientId);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Offers</CardTitle>
        {isStaff && (
          <OfferEditor
            trigger={
              <Button size="sm" variant="outline" className="gap-2">
                <Plus className="h-4 w-4" /> New offer
              </Button>
            }
            onSubmit={(o) =>
              upsert.mutate(o, {
                onSuccess: () => toast.success('Offer saved.'),
                onError: () => toast.error("Couldn't save."),
              })
            }
          />
        )}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-24 rounded-lg" />
          </div>
        ) : offers.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">No offers added yet.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {offers.map((offer) => (
              <div key={offer.id} className="rounded-lg border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-primary" />
                    <p className="font-medium leading-tight">{offer.title}</p>
                  </div>
                  <Badge variant={offer.status === 'active' ? 'default' : 'outline'} className="text-[10px]">
                    {STATUS_LABEL[offer.status]}
                  </Badge>
                </div>
                {offer.description && (
                  <p className="mt-1 text-sm text-muted-foreground">{offer.description}</p>
                )}
                {offer.terms && (
                  <p className="mt-1 text-xs font-medium text-emerald-600">{offer.terms}</p>
                )}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    {offer.valid_until ? `valid until ${offer.valid_until}` : ''}
                  </span>
                  {isStaff && (
                    <div className="flex items-center gap-1">
                      <OfferEditor
                        offer={offer}
                        trigger={
                          <Button size="icon" variant="ghost" className="h-7 w-7">
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        }
                        onSubmit={(patch) =>
                          upsert.mutate(
                            { ...patch, id: offer.id },
                            {
                              onSuccess: () => toast.success('Offer updated.'),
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
                          remove.mutate(offer.id, {
                            onSuccess: () => toast.success('Offer removed.'),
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

function OfferEditor({
  offer,
  trigger,
  onSubmit,
}: {
  offer?: ClientOffer;
  trigger: React.ReactNode;
  onSubmit: (offer: Partial<ClientOffer> & { title: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(offer?.title ?? '');
  const [description, setDescription] = useState(offer?.description ?? '');
  const [terms, setTerms] = useState(offer?.terms ?? '');
  const [validUntil, setValidUntil] = useState(offer?.valid_until ?? '');
  const [status, setStatus] = useState<ClientOffer['status']>(offer?.status ?? 'active');

  const submit = () => {
    if (!title.trim()) {
      toast.error('Enter the offer title.');
      return;
    }
    onSubmit({
      title: title.trim(),
      description: description || null,
      terms: terms || null,
      valid_until: validUntil || null,
      status,
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent>
        <h3 className="text-lg font-semibold">{offer ? 'Edit offer' : 'New offer'}</h3>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g.: 10% off the first order" />
          </div>
          <div className="space-y-1">
            <Label>Conditions</Label>
            <Input value={terms} onChange={(e) => setTerms(e.target.value)} placeholder="e.g.: free shipping + 10% off above 10kg" />
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Valid until</Label>
              <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Status</Label>
              <select
                className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as ClientOffer['status'])}
              >
                <option value="active">Available</option>
                <option value="accepted">Accepted</option>
                <option value="expired">Expired</option>
              </select>
            </div>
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
