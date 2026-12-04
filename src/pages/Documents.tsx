import { useClient, ALL_CLIENTS_ID } from "@/contexts/ClientContext";
import AppLayout from "@/components/layout/AppLayout";
import { DocumentsList } from "@/components/documents/DocumentsList";
import { ClientLoginsList } from "@/components/documents/ClientLoginsList";
import { ClientLinksList } from "@/components/documents/ClientLinksList";
import { FileText, AlertCircle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function Documents() {
  const { selectedClient } = useClient();
  
  const clientId = selectedClient?.id === ALL_CLIENTS_ID ? null : selectedClient?.id;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <FileText className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Documentos</h1>
            <p className="text-muted-foreground text-sm">
              Gerencie documentos e acessos do cliente
            </p>
          </div>
        </div>

        {!clientId ? (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Selecione um cliente no menu lateral para visualizar seus documentos.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-6">
            <DocumentsList clientId={clientId} />
            <ClientLoginsList clientId={clientId} />
            <ClientLinksList clientId={clientId} />
          </div>
        )}
      </div>
    </AppLayout>
  );
}
