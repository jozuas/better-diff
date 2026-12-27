import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation } from "@tanstack/react-query";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { notice } from "./notice";

interface CopyingProps {
  text: string;
  // The button that copies it, which says that it's copied while it is.
  children: (isCopied: boolean, onCopy: () => void) => ReactNode;
}

// What copies the text, and whether to say it's copied, as it is for a moment once it has been.
export function Copying({ text, children }: CopyingProps): ReactElement {
  const toast = useToast();
  const [copied, setCopied] = useState<string>();
  const copiedNotice = useMemo(() => notice(setCopied), []);

  useEffect(() => copiedNotice.dispose, [copiedNotice]);

  const { mutate } = useMutation({
    mutationFn: copyText,
    onSuccess: (_, now) => {
      copiedNotice.show(now);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  return (
    <>
      {children(copied === text, () => {
        mutate(text);
      })}
    </>
  );
}
