-- Onboarding IMEDIATO de webhooks: assim que uma conta recebe a API key do
-- Pipedrive (insert ou update), dispara o registro dos webhooks na hora, sem
-- esperar o cron de 30min (que continua como rede de segurança).
--
-- Usa pg_net (net.http_post) para chamar a edge function pipedrive-register-
-- webhooks em modo single ({clientId}). A chamada é assíncrona (enfileirada
-- pelo pg_net), então não trava o insert/update da conta.

CREATE OR REPLACE FUNCTION public.trigger_register_pipedrive_webhooks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Só quando a conta está ativa, tem API key, ainda não tem webhook, e (no
  -- update) a API key acabou de ser definida/alterada. A própria função de
  -- registro grava token/secret/enabled_at, então enabled_at != null impede
  -- re-disparo e não há loop (ela não mexe em api_key/is_active).
  IF NEW.pipedrive_api_key IS NOT NULL
     AND NEW.pipedrive_webhook_enabled_at IS NULL
     AND COALESCE(NEW.is_active, true) = true
     AND (TG_OP = 'INSERT' OR NEW.pipedrive_api_key IS DISTINCT FROM OLD.pipedrive_api_key)
  THEN
    PERFORM net.http_post(
      url := 'http://kong:8000/functions/v1/pipedrive-register-webhooks',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (
          SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_service_key'
        )
      ),
      body := jsonb_build_object('clientId', NEW.id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS register_pipedrive_webhooks ON public.clients;
CREATE TRIGGER register_pipedrive_webhooks
  AFTER INSERT OR UPDATE OF pipedrive_api_key, is_active ON public.clients
  FOR EACH ROW EXECUTE FUNCTION public.trigger_register_pipedrive_webhooks();
