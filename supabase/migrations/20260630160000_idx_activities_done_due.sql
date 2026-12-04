-- Performance da Reunião Diária: a query de atividades concluídas
-- (pipedrive_activities WHERE client_id IN (...) AND done = true AND due_date
-- entre X e Y) fazia SEQ SCAN nas ~33k linhas (~215ms) por falta de índice em
-- done/due_date, e ainda repetia a cada página do fetchAll. Este índice
-- transforma em index-only scan (~48ms) e barateia a paginação.
CREATE INDEX IF NOT EXISTS idx_pipedrive_activities_done_due
  ON public.pipedrive_activities (client_id, done, due_date);
