
-- Add client_id column to canvas_objections
ALTER TABLE canvas_objections ADD COLUMN client_id UUID REFERENCES clients(id);

-- Populate client_id from existing canvas_id via sales_model_canvas
UPDATE canvas_objections co SET client_id = smc.client_id FROM sales_model_canvas smc WHERE smc.id = co.canvas_id;

-- Make client_id NOT NULL after populating
ALTER TABLE canvas_objections ALTER COLUMN client_id SET NOT NULL;

-- Make canvas_id nullable (keep for compatibility)
ALTER TABLE canvas_objections ALTER COLUMN canvas_id DROP NOT NULL;

-- Create index for client_id queries
CREATE INDEX idx_canvas_objections_client_id ON canvas_objections(client_id);
