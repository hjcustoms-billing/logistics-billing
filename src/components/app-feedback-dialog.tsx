import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { submitAppFeedback } from "@/lib/app-feedback";
import { errorToMessage } from "@/lib/errors";
import { toast } from "sonner";

export function AppFeedbackDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");

  const send = useMutation({
    mutationFn: () => submitAppFeedback(message),
    onSuccess: () => {
      toast.success("의견을 남겨 주셔서 감사합니다");
      setMessage("");
      onClose();
    },
    onError: (e: unknown) => toast.error("의견을 보내지 못했습니다", { description: errorToMessage(e) }),
  });

  function skip() {
    setMessage("");
    onClose();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) skip();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>프로그램에 대한 의견을 남겨 주세요</DialogTitle>
          <DialogDescription>
            불편했던 점이나 있으면 좋을 기능을 적어 주시면 개선에 반영하겠습니다. 건너뛰셔도 됩니다.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, 2000))}
          placeholder="예: 이 화면에서 이런 점이 불편했어요 / 이런 기능이 있으면 좋겠어요"
          className="min-h-32"
          maxLength={2000}
        />
        <p className="text-right text-xs text-muted-foreground">{message.trim().length}/2000</p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={skip} disabled={send.isPending}>
            건너뛰기
          </Button>
          <Button
            type="button"
            disabled={send.isPending || !message.trim()}
            onClick={() => send.mutate()}
          >
            {send.isPending ? "보내는 중..." : "보내기"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
