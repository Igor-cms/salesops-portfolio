import { toast } from "sonner";

// Status devolvido por calendar-booking (create_meeting / link_meeting_deal)
// ao tentar completar o e-mail da organizacao no Pipedrive.
export type OrgEmailStatus =
  | "already_registered"
  | "saved"
  | "skipped_no_field"
  | "skipped_no_org"
  | "skipped_blank_email"
  | "error";

// notifyOrgEmailStatus: traduz o status do backfill em um toast.
// Casos sem acao para o usuario (skipped_no_org / skipped_blank_email / null)
// sao silenciosos.
export function notifyOrgEmailStatus(status: OrgEmailStatus | null | undefined) {
  switch (status) {
    case "already_registered":
      toast.info("Email já cadastrado na organização do Pipedrive", {
        description: "Nenhuma alteração foi feita.",
      });
      break;
    case "saved":
      toast.success("Email salvo na organização do Pipedrive", {
        description: "O campo de email da organização foi preenchido.",
      });
      break;
    case "skipped_no_field":
      toast.warning("Campo de email da organização não encontrado no Pipedrive");
      break;
    case "error":
      toast.warning("Não foi possível atualizar o email da organização no Pipedrive");
      break;
    default:
      // skipped_no_org / skipped_blank_email / null -> silencioso
      break;
  }
}
