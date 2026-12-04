-- Create storage bucket for suggestion screenshots
INSERT INTO storage.buckets (id, name, public) 
VALUES ('suggestion-screenshots', 'suggestion-screenshots', true);

-- Create policy to allow authenticated users to upload
CREATE POLICY "Authenticated users can upload suggestion screenshots"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'suggestion-screenshots');

-- Create policy to allow public read access
CREATE POLICY "Anyone can view suggestion screenshots"
ON storage.objects FOR SELECT
USING (bucket_id = 'suggestion-screenshots');

-- Create policy to allow users to delete their own screenshots
CREATE POLICY "Users can delete their own suggestion screenshots"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'suggestion-screenshots' AND auth.uid()::text = (storage.foldername(name))[1]);

-- Add screenshot_url column to suggestions table
ALTER TABLE public.suggestions 
ADD COLUMN screenshot_url TEXT;