// Knowledge Base: material de estudo e conteúdo interno da SalesOps.
//
// A lista é um catálogo dos metadados da pasta no Drive, alimentado pelo
// kb-drive-sync. Os arquivos não vivem aqui: abrir leva ao visualizador do
// Drive, que resolve PDF, Docs, Sheets e vídeo melhor do que qualquer coisa
// que a gente montasse.
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { BookOpen, HardDrive, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { DocumentCard } from '@/components/documents/DocumentCard';
import { KnowledgeUploadDialog } from './KnowledgeUploadDialog';

// Tabela nova, ainda fora do types.ts gerado.
const db = supabase as unknown as { from: (table: string) => any };

interface KnowledgeFile {
  id: string;
  drive_file_id: string;
  name: string;
  categoria: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  web_view_link: string | null;
}

const TODAS = '__todas__';

export function KnowledgeBaseTab() {
  const { effectiveIsOwner } = useAuth();
  const queryClient = useQueryClient();
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState<string>(TODAS);
  const [uploadAberto, setUploadAberto] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  const { data: arquivos = [], isLoading } = useQuery<KnowledgeFile[]>({
    queryKey: ['knowledge-files'],
    queryFn: async () => {
      const { data, error } = await db
        .from('knowledge_files')
        .select('id, drive_file_id, name, categoria, mime_type, size_bytes, web_view_link')
        .order('name');
      if (error) throw error;
      return (data ?? []) as KnowledgeFile[];
    },
  });

  // Só o owner conecta, então só ele precisa saber do estado da conexão. Para
  // os demais, uma base vazia é só uma base vazia.
  const { data: status } = useQuery<{ conectado: boolean }>({
    queryKey: ['kb-drive-status'],
    enabled: effectiveIsOwner,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('kb-drive-oauth', {
        body: { action: 'get_status' },
      });
      if (error) throw error;
      return data;
    },
  });

  // Retorno do Google: o callback devolve ?kb_conectado=1 ou ?kb_error=...
  // Sem isto, uma autorização recusada voltaria para uma tela idêntica à de
  // antes, sem dizer que falhou.
  useEffect(() => {
    const ok = searchParams.get('kb_conectado');
    const erro = searchParams.get('kb_error');
    if (!ok && !erro) return;

    if (ok) {
      toast.success('Google Drive conectado');
      queryClient.invalidateQueries({ queryKey: ['kb-drive-status'] });
    }
    if (erro) toast.error('Não foi possível conectar', { description: erro });

    const limpo = new URLSearchParams(searchParams);
    limpo.delete('kb_conectado');
    limpo.delete('kb_error');
    setSearchParams(limpo, { replace: true });
  }, [searchParams, setSearchParams, queryClient]);

  const categorias = useMemo(
    () => [...new Set(arquivos.map((a) => a.categoria).filter(Boolean))].sort() as string[],
    [arquivos],
  );

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return arquivos.filter((a) => {
      const naCategoria = categoria === TODAS || a.categoria === categoria;
      const naBusca = !termo || a.name.toLowerCase().includes(termo);
      return naCategoria && naBusca;
    });
  }, [arquivos, busca, categoria]);

  const conectar = async () => {
    try {
      const { data, error } = await supabase.functions.invoke('kb-drive-oauth', {
        body: { action: 'initiate_auth', redirect_url: window.location.href },
      });
      if (error) throw error;
      window.location.href = data.auth_url;
    } catch (err) {
      console.error('Erro ao iniciar conexão com o Drive:', err);
      toast.error('Não foi possível abrir a autorização do Google');
    }
  };

  const remover = async (id: string) => {
    // Some só do catálogo; o arquivo continua no Drive. Apagar lá exigiria
    // permissão de escrita sobre material que outra pessoa pode ter subido, e
    // "removi da lista" é uma expectativa mais segura que "destruí o arquivo".
    const { error } = await db.from('knowledge_files').delete().eq('id', id);
    if (error) {
      toast.error('Não foi possível remover');
      return;
    }
    toast.success('Removido da lista', {
      description: 'O arquivo continua no Drive; a próxima varredura pode trazê-lo de volta.',
    });
    queryClient.invalidateQueries({ queryKey: ['knowledge-files'] });
  };

  const abrir = (arquivo: KnowledgeFile) => {
    if (!arquivo.web_view_link) {
      toast.error('Este material está sem link de abertura');
      return;
    }
    window.open(arquivo.web_view_link, '_blank', 'noopener');
  };

  return (
    <div className="space-y-4">
      {effectiveIsOwner && status && !status.conectado && (
        <Card className="border-dashed">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
                <HardDrive className="h-5 w-5 text-muted-foreground" />
              </div>
              <div>
                <p className="font-medium">Drive da Knowledge Base não conectado</p>
                <p className="text-xs text-muted-foreground">
                  Enquanto não conectar, a biblioteca fica vazia para todo mundo.
                </p>
              </div>
            </div>
            <Button size="sm" onClick={conectar}>Conectar Google Drive</Button>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar material..."
            className="w-64 pl-8"
          />
        </div>
        <Button size="sm" onClick={() => setUploadAberto(true)}>
          <Plus className="mr-1 h-4 w-4" />
          Adicionar material
        </Button>
      </div>

      {categorias.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Badge
            variant={categoria === TODAS ? 'default' : 'outline'}
            className="cursor-pointer"
            onClick={() => setCategoria(TODAS)}
          >
            Todas ({arquivos.length})
          </Badge>
          {categorias.map((c) => (
            <Badge
              key={c}
              variant={categoria === c ? 'default' : 'outline'}
              className="cursor-pointer"
              onClick={() => setCategoria(c)}
            >
              {c} ({arquivos.filter((a) => a.categoria === c).length})
            </Badge>
          ))}
        </div>
      )}

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : filtrados.length === 0 ? (
        // Dois vazios diferentes: base sem nada e busca sem resultado. A mesma
        // mensagem para os dois faria alguém achar que a base está vazia
        // quando só o termo não bateu.
        <div className="py-12 text-center text-muted-foreground">
          <BookOpen className="mx-auto mb-3 h-10 w-10 opacity-40" />
          {arquivos.length === 0 ? (
            <>
              <p className="font-medium">Nenhum material ainda</p>
              <p className="text-sm">
                O conteúdo vem da pasta no Drive, e também dá para adicionar por aqui.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium">Nada encontrado</p>
              <p className="text-sm">Tente outro termo ou volte para todas as categorias.</p>
            </>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtrados.map((arquivo) => (
            <DocumentCard
              key={arquivo.id}
              document={{
                id: arquivo.id,
                name: arquivo.name,
                description: null,
                file_type: arquivo.mime_type,
                file_size: arquivo.size_bytes,
                category: arquivo.categoria,
              }}
              onOpen={() => abrir(arquivo)}
              onDelete={remover}
              canDelete
            />
          ))}
        </div>
      )}

      <KnowledgeUploadDialog
        open={uploadAberto}
        onOpenChange={setUploadAberto}
        categorias={categorias}
        onEnviado={() => queryClient.invalidateQueries({ queryKey: ['knowledge-files'] })}
      />
    </div>
  );
}
