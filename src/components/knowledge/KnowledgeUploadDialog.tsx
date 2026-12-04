// Adicionar material à Knowledge Base.
//
// O arquivo vai para o Drive da base, não para o storage da plataforma — uma
// fonte só. Quem escreve é a credencial da instalação (ver kb-drive-upload),
// então quem sobe não precisa ter acesso ao Drive.
import { useRef, useState } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

const NOVA = '__nova__';
const SEM_CATEGORIA = '__nenhuma__';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Categorias já existentes, para não inventar uma variante de uma que existe. */
  categorias: string[];
  onEnviado: () => void;
}

export function KnowledgeUploadDialog({ open, onOpenChange, categorias, onEnviado }: Props) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [categoriaEscolhida, setCategoriaEscolhida] = useState<string>(SEM_CATEGORIA);
  const [categoriaNova, setCategoriaNova] = useState('');
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const limpar = () => {
    setArquivo(null);
    setCategoriaEscolhida(SEM_CATEGORIA);
    setCategoriaNova('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const enviar = async () => {
    if (!arquivo) {
      toast.error('Escolha um arquivo');
      return;
    }
    const categoria =
      categoriaEscolhida === NOVA ? categoriaNova.trim()
      : categoriaEscolhida === SEM_CATEGORIA ? ''
      : categoriaEscolhida;

    if (categoriaEscolhida === NOVA && !categoria) {
      toast.error('Dê um nome à categoria');
      return;
    }

    setEnviando(true);
    try {
      // FormData e não JSON: o arquivo vai como binário, sem o inchaço de
      // base64 nem o custo de converter dos dois lados.
      const form = new FormData();
      form.append('file', arquivo);
      form.append('categoria', categoria);

      const { data, error } = await supabase.functions.invoke('kb-drive-upload', {
        body: form,
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast.success('Material adicionado');
      limpar();
      onOpenChange(false);
      onEnviado();
    } catch (err) {
      console.error('Erro ao enviar material:', err);
      toast.error('Não foi possível enviar', {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) limpar();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adicionar material</DialogTitle>
          <DialogDescription>
            O arquivo vai para o Drive da Knowledge Base e aparece aqui na hora.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="kb-arquivo">Arquivo</Label>
            <Input
              id="kb-arquivo"
              ref={inputRef}
              type="file"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="kb-categoria">Categoria</Label>
            <Select value={categoriaEscolhida} onValueChange={setCategoriaEscolhida}>
              <SelectTrigger id="kb-categoria">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_CATEGORIA}>Sem categoria</SelectItem>
                {categorias.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
                <SelectItem value={NOVA}>Nova categoria…</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Cada categoria é uma subpasta no Drive. Criar uma aqui cria a pasta lá.
            </p>
          </div>

          {categoriaEscolhida === NOVA && (
            <div className="space-y-2">
              <Label htmlFor="kb-categoria-nova">Nome da categoria</Label>
              <Input
                id="kb-categoria-nova"
                autoFocus
                value={categoriaNova}
                onChange={(e) => setCategoriaNova(e.target.value)}
                placeholder="Ex.: Vendas"
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={enviando}>
            Cancelar
          </Button>
          <Button onClick={enviar} disabled={enviando}>
            {enviando ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <Upload className="mr-1 h-4 w-4" />
            )}
            Adicionar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
