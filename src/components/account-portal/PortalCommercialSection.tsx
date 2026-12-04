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
import { Truck, Package, Pencil, Plus, Trash2, ExternalLink } from 'lucide-react';
import {
  useCommercialTerms,
  useCatalogItems,
  type CatalogItem,
} from '@/hooks/useClientCommercial';

interface Props {
  clientId: string;
  currency?: string | null;
  isStaff: boolean;
}

function money(v: number | null | undefined, currency: string): string {
  if (v == null) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(v);
}

export default function PortalCommercialSection({ clientId, currency, isStaff }: Props) {
  const cur = currency ?? 'USD';
  const { terms, isLoading: termsLoading, save } = useCommercialTerms(clientId);
  const { items, isLoading: itemsLoading, upsert, remove } = useCatalogItems(clientId);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Commercial terms</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Free shipping + MOQ */}
        {termsLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-20 rounded-lg" />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Truck className="h-4 w-4" /> Free shipping
              </div>
              <p className="mt-1 text-lg font-bold">
                {terms?.free_shipping_threshold != null
                  ? `above ${money(terms.free_shipping_threshold, cur)}`
                  : terms?.free_shipping_notes || '—'}
              </p>
              {terms?.free_shipping_threshold != null && terms?.free_shipping_notes && (
                <p className="text-xs text-muted-foreground">{terms.free_shipping_notes}</p>
              )}
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Package className="h-4 w-4" /> Minimum order (MOQ)
              </div>
              <p className="mt-1 text-lg font-bold">
                {terms?.moq_value != null
                  ? `${terms.moq_value}${terms.moq_unit ? ` ${terms.moq_unit}` : ''}`
                  : '—'}
              </p>
            </div>
          </div>
        )}

        {isStaff && (
          <TermsEditor
            clientId={clientId}
            terms={terms}
            onSave={(patch) =>
              save.mutate(patch, {
                onSuccess: () => toast.success('Terms updated.'),
                onError: () => toast.error("Couldn't save."),
              })
            }
          />
        )}

        {/* Catálogo */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-medium">Coffee catalog</p>
            {isStaff && (
              <CatalogItemEditor
                trigger={
                  <Button size="sm" variant="outline" className="gap-2">
                    <Plus className="h-4 w-4" /> Add coffee
                  </Button>
                }
                onSubmit={(item) =>
                  upsert.mutate(item, {
                    onSuccess: () => toast.success('Coffee added.'),
                    onError: () => toast.error("Couldn't save."),
                  })
                }
              />
            )}
          </div>

          {itemsLoading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 rounded-lg" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No coffees added yet.</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <div key={item.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium leading-tight">{item.name}</p>
                    {!item.in_stock && (
                      <Badge variant="outline" className="text-[10px]">out of stock</Badge>
                    )}
                  </div>
                  {(item.origin || item.roast) && (
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {[item.origin, item.roast].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {item.description && (
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{item.description}</p>
                  )}
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-semibold">{money(item.price, cur)}</span>
                    <div className="flex items-center gap-1">
                      {item.url && (
                        <a href={item.url} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground">
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                      {isStaff && (
                        <>
                          <CatalogItemEditor
                            item={item}
                            trigger={
                              <Button size="icon" variant="ghost" className="h-7 w-7">
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            }
                            onSubmit={(patch) =>
                              upsert.mutate(
                                { ...patch, id: item.id },
                                {
                                  onSuccess: () => toast.success('Coffee updated.'),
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
                              remove.mutate(item.id, {
                                onSuccess: () => toast.success('Coffee removed.'),
                                onError: () => toast.error("Couldn't remove."),
                              })
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TermsEditor({
  terms,
  onSave,
}: {
  clientId: string;
  terms: { free_shipping_threshold: number | null; free_shipping_notes: string | null; moq_value: number | null; moq_unit: string | null } | null;
  onSave: (patch: Record<string, unknown>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [threshold, setThreshold] = useState('');
  const [notes, setNotes] = useState('');
  const [moq, setMoq] = useState('');
  const [unit, setUnit] = useState('');

  const openDialog = () => {
    setThreshold(terms?.free_shipping_threshold?.toString() ?? '');
    setNotes(terms?.free_shipping_notes ?? '');
    setMoq(terms?.moq_value?.toString() ?? '');
    setUnit(terms?.moq_unit ?? '');
    setOpen(true);
  };

  const submit = () => {
    onSave({
      free_shipping_threshold: threshold ? Number(threshold) : null,
      free_shipping_notes: notes || null,
      moq_value: moq ? Number(moq) : null,
      moq_unit: unit || null,
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button size="sm" variant="ghost" className="gap-2 text-muted-foreground" onClick={openDialog}>
        <Pencil className="h-4 w-4" /> Edit free shipping & MOQ
      </Button>
      <DialogContent>
        <h3 className="text-lg font-semibold">Commercial terms</h3>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Free shipping above (amount)</Label>
            <Input type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} placeholder="e.g.: 500" />
          </div>
          <div className="space-y-1">
            <Label>Shipping notes</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g.: Southeast only; free standard shipping" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Minimum order (MOQ)</Label>
              <Input type="number" value={moq} onChange={(e) => setMoq(e.target.value)} placeholder="e.g.: 5" />
            </div>
            <div className="space-y-1">
              <Label>Unit</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="kg / bags / units" />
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

function CatalogItemEditor({
  item,
  trigger,
  onSubmit,
}: {
  item?: CatalogItem;
  trigger: React.ReactNode;
  onSubmit: (item: Partial<CatalogItem> & { name: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(item?.name ?? '');
  const [price, setPrice] = useState(item?.price?.toString() ?? '');
  const [origin, setOrigin] = useState(item?.origin ?? '');
  const [roast, setRoast] = useState(item?.roast ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [description, setDescription] = useState(item?.description ?? '');

  const submit = () => {
    if (!name.trim()) {
      toast.error('Enter the coffee name.');
      return;
    }
    onSubmit({
      name: name.trim(),
      price: price ? Number(price) : null,
      origin: origin || null,
      roast: roast || null,
      url: url || null,
      description: description || null,
    });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <span onClick={() => setOpen(true)}>{trigger}</span>
      <DialogContent>
        <h3 className="text-lg font-semibold">{item ? 'Edit coffee' : 'Add coffee'}</h3>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g.: Yellow Bourbon" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Price</Label>
              <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g.: 45" />
            </div>
            <div className="space-y-1">
              <Label>Roast</Label>
              <Input value={roast} onChange={(e) => setRoast(e.target.value)} placeholder="e.g.: medium" />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Origin</Label>
            <Input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="e.g.: Cerrado Mineiro" />
          </div>
          <div className="space-y-1">
            <Label>Website link</Label>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
          </div>
          <div className="space-y-1">
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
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
