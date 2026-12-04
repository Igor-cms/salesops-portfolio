import { useState, useRef } from "react";
import { useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Send, ImagePlus, X, Sparkles, ArrowLeft } from "lucide-react";

interface SuggestionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmitted?: () => void;
}

const pageNames: Record<string, string> = {
  "/": "Dashboard",
  "/planning": "Planning",
  "/pipeline": "Pipeline",
  "/calendar": "Schedule",
  "/tasks": "Tasks",
  "/team": "Team",
  "/clients": "Clients",
  "/commissions": "Commissions",
  "/chat": "AI Chat",
  "/settings": "Settings",
};

export function SuggestionDialog({ open, onOpenChange, onSubmitted }: SuggestionDialogProps) {
  const location = useLocation();
  const { user } = useAuth();
  const [content, setContent] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Step 2 state
  const [step, setStep] = useState<1 | 2>(1);
  const [generatedPrompt, setGeneratedPrompt] = useState("");
  const [userObservation, setUserObservation] = useState("");
  const [aiFailed, setAiFailed] = useState(false);

  const currentPage = pageNames[location.pathname] || location.pathname;

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error("A imagem deve ter no máximo 5MB");
        return;
      }
      if (!file.type.startsWith("image/")) {
        toast.error("Apenas imagens são permitidas");
        return;
      }
      setSelectedImage(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeImage = () => {
    setSelectedImage(null);
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const uploadImage = async (): Promise<string | null> => {
    if (!selectedImage || !user) return null;

    const fileExt = selectedImage.name.split(".").pop();
    const fileName = `${user.id}/${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from("suggestion-screenshots")
      .upload(fileName, selectedImage);

    if (uploadError) {
      console.error("Upload error:", uploadError);
      const err: any = new Error(uploadError.message || "Falha no upload");
      err.__stage = "upload";
      throw err;
    }

    const { data: urlData } = supabase.storage
      .from("suggestion-screenshots")
      .getPublicUrl(fileName);

    return urlData.publicUrl;
  };

  const handleGeneratePrompt = async () => {
    if (!content.trim()) return;

    setIsGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-suggestion-prompt", {
        body: { content: content.trim(), page_route: location.pathname },
      });

      if (error) throw error;

      setGeneratedPrompt(data?.prompt || "");
      setAiFailed(false);
      setStep(2);
    } catch (error: any) {
      console.error("Error generating prompt:", error);
      setAiFailed(true);

      // supabase.functions.invoke attaches the Response in error.context for non-2xx
      const status: number | undefined = error?.context?.status;
      let message = "Serviço de IA indisponível. Você pode enviar sem prompt gerado.";
      if (status === 429) {
        message = "Limite de uso da IA atingido. Tente novamente em instantes ou envie sem prompt.";
      } else if (status === 402) {
        message = "Créditos da IA esgotados. Envie sem prompt gerado.";
      }
      toast.error(message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSubmit = async () => {
    if (!content.trim() || !user) return;

    setIsSubmitting(true);
    try {
      let screenshotUrl: string | null = null;

      if (selectedImage) {
        screenshotUrl = await uploadImage();
      }

      const { error } = await supabase
        .from("suggestions")
        .insert({
          user_id: user.id,
          page_route: location.pathname,
          content: content.trim(),
          screenshot_url: screenshotUrl,
          ai_generated_prompt: generatedPrompt.trim() || null,
          user_observation: userObservation.trim() || null,
        } as any);

      if (error) {
        const err: any = new Error(error.message);
        err.__stage = "insert";
        throw err;
      }

      toast.success("Sugestão enviada com sucesso!");
      resetForm();
      onOpenChange(false);
      onSubmitted?.();
    } catch (error: any) {
      console.error("Error submitting suggestion:", error);
      const stage = error?.__stage;
      const detail = error?.message ? `: ${error.message}` : "";
      if (stage === "upload") {
        toast.error(`Erro ao enviar screenshot${detail}`);
      } else if (stage === "insert") {
        toast.error(`Erro ao salvar sugestão${detail}`);
      } else {
        toast.error(`Erro ao enviar sugestão${detail}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setContent("");
    setGeneratedPrompt("");
    setUserObservation("");
    setAiFailed(false);
    setStep(1);
    removeImage();
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) resetForm();
    onOpenChange(open);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {step === 1 ? "Enviar Sugestão" : "Revisar Prompt"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? "Descreva sua sugestão. A IA vai gerar um prompt estruturado para revisão."
              : "Revise o prompt gerado pela IA. Edite se necessário e confirme o envio."
            }
          </DialogDescription>
        </DialogHeader>

        {step === 1 ? (
          <div className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label>Página</Label>
              <div>
                <Badge variant="secondary">{currentPage}</Badge>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="suggestion">Sua sugestão</Label>
              <Textarea
                id="suggestion"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Descreva sua sugestão para melhorar esta página..."
                rows={5}
                className="resize-none"
              />
            </div>

            <div className="space-y-2">
              <Label>Screenshot (opcional)</Label>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageSelect}
                accept="image/*"
                className="hidden"
              />

              {imagePreview ? (
                <div className="relative inline-block">
                  <img
                    src={imagePreview}
                    alt="Preview"
                    className="max-h-32 rounded-md border"
                  />
                  <Button
                    variant="destructive"
                    size="icon"
                    className="absolute -top-2 -right-2 h-6 w-6"
                    onClick={removeImage}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full"
                >
                  <ImagePlus className="mr-2 h-4 w-4" />
                  Anexar Screenshot
                </Button>
              )}
            </div>

            <Button
              onClick={handleGeneratePrompt}
              className="w-full"
              disabled={!content.trim() || isGenerating || isSubmitting}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Gerando prompt...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  {aiFailed ? "Tentar IA novamente" : "Enviar Sugestão"}
                </>
              )}
            </Button>

            {aiFailed && (
              <Button
                onClick={handleSubmit}
                variant="outline"
                className="w-full"
                disabled={!content.trim() || isSubmitting || isGenerating}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    Enviar sem prompt da IA
                  </>
                )}
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="generated-prompt">Prompt gerado pela IA</Label>
              <Textarea
                id="generated-prompt"
                value={generatedPrompt}
                onChange={(e) => setGeneratedPrompt(e.target.value)}
                rows={8}
                className="resize-none text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="observation">Observação (opcional)</Label>
              <Textarea
                id="observation"
                value={userObservation}
                onChange={(e) => setUserObservation(e.target.value)}
                placeholder="Adicione contexto extra ou detalhes relevantes..."
                rows={3}
                className="resize-none"
              />
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => setStep(1)}
                className="flex-1"
                disabled={isSubmitting}
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Voltar
              </Button>
              <Button
                onClick={handleSubmit}
                className="flex-1"
                disabled={(!generatedPrompt.trim() && !content.trim()) || isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    Enviar Sugestão
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
