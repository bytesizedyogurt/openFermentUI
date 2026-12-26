import { useStore } from '@/store';

/** Why a key or a button did nothing, said once for as long as the words stand. */
export const tell = (text: string) => {
  const { toasts, toast } = useStore.getState();
  if (!toasts.some((t) => t.text === text)) toast({ kind: 'info', text });
};
