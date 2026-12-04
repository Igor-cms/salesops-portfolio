INSERT INTO storage.buckets (id, name, public) 
VALUES ('client-documents', 'client-documents', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users can read documents" 
ON storage.objects FOR SELECT 
TO authenticated 
USING (bucket_id = 'client-documents');

CREATE POLICY "Authenticated users can upload documents" 
ON storage.objects FOR INSERT 
TO authenticated 
WITH CHECK (bucket_id = 'client-documents');

CREATE POLICY "Authenticated users can update documents" 
ON storage.objects FOR UPDATE 
TO authenticated 
USING (bucket_id = 'client-documents');

CREATE POLICY "Authenticated users can delete documents" 
ON storage.objects FOR DELETE 
TO authenticated 
USING (bucket_id = 'client-documents');