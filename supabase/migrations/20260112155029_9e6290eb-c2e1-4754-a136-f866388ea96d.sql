-- Tabela principal de estratégia anual
CREATE TABLE public.annual_strategy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year integer NOT NULL,
  vision text,
  main_challenges text,
  key_initiatives text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  created_by uuid REFERENCES public.profiles(id),
  UNIQUE(year)
);

-- Tabela de projeções por cliente
CREATE TABLE public.annual_client_projections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id uuid REFERENCES public.annual_strategy(id) ON DELETE CASCADE NOT NULL,
  client_id uuid REFERENCES public.clients(id) ON DELETE CASCADE NOT NULL,
  total_annual_target numeric DEFAULT 0,
  growth_strategy text,
  key_objectives text,
  risks text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  UNIQUE(strategy_id, client_id)
);

-- Tabela de metas mensais por cliente
CREATE TABLE public.annual_monthly_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  projection_id uuid REFERENCES public.annual_client_projections(id) ON DELETE CASCADE NOT NULL,
  month integer NOT NULL,
  revenue_target numeric DEFAULT 0,
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  UNIQUE(projection_id, month)
);

-- Tabela de macro objetivos do ano
CREATE TABLE public.annual_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  strategy_id uuid REFERENCES public.annual_strategy(id) ON DELETE CASCADE NOT NULL,
  objective_title text NOT NULL,
  description text,
  success_metrics text,
  priority integer DEFAULT 1,
  status text DEFAULT 'planned',
  due_quarter integer,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.annual_strategy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annual_client_projections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annual_monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.annual_objectives ENABLE ROW LEVEL SECURITY;

-- RLS Policies for annual_strategy
CREATE POLICY "Managers can view annual strategy"
ON public.annual_strategy
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can insert annual strategy"
ON public.annual_strategy
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can update annual strategy"
ON public.annual_strategy
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete annual strategy"
ON public.annual_strategy
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- RLS Policies for annual_client_projections
CREATE POLICY "Managers can view client projections"
ON public.annual_client_projections
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can insert client projections"
ON public.annual_client_projections
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can update client projections"
ON public.annual_client_projections
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete client projections"
ON public.annual_client_projections
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- RLS Policies for annual_monthly_targets
CREATE POLICY "Managers can view monthly targets"
ON public.annual_monthly_targets
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can insert monthly targets"
ON public.annual_monthly_targets
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can update monthly targets"
ON public.annual_monthly_targets
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete monthly targets"
ON public.annual_monthly_targets
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- RLS Policies for annual_objectives
CREATE POLICY "Managers can view objectives"
ON public.annual_objectives
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can insert objectives"
ON public.annual_objectives
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can update objectives"
ON public.annual_objectives
FOR UPDATE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
)
WITH CHECK (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

CREATE POLICY "Managers can delete objectives"
ON public.annual_objectives
FOR DELETE
TO authenticated
USING (
  public.has_role(auth.uid(), 'owner') OR
  public.has_role(auth.uid(), 'manager') OR
  public.has_role(auth.uid(), 'developer')
);

-- Triggers for updated_at
CREATE TRIGGER update_annual_strategy_updated_at
  BEFORE UPDATE ON public.annual_strategy
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_annual_client_projections_updated_at
  BEFORE UPDATE ON public.annual_client_projections
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_annual_monthly_targets_updated_at
  BEFORE UPDATE ON public.annual_monthly_targets
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

CREATE TRIGGER update_annual_objectives_updated_at
  BEFORE UPDATE ON public.annual_objectives
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();