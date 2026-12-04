-- Adicionar coluna is_wallet_pipeline na tabela funnel_stages
ALTER TABLE funnel_stages 
ADD COLUMN IF NOT EXISTS is_wallet_pipeline boolean DEFAULT false;

-- Adicionar coluna para armazenar receita por stage
ALTER TABLE funnel_stages 
ADD COLUMN IF NOT EXISTS stage_revenue numeric DEFAULT 0;